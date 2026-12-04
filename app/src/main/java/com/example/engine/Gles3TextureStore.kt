package com.example.engine

import android.opengl.GLES30
import java.nio.ByteBuffer

/** Immutable upload policy validated before any GPU allocation. */
data class Gles3TextureUpload(
    val width: Int,
    val height: Int,
    val generateMipmaps: Boolean = false,
    val contentHash: String? = null
) {
    fun requiredBytes(): Long {
        if (width <= 0 || height <= 0) return Long.MAX_VALUE
        val base = width.toLong() * height.toLong() * 4L
        return if (generateMipmaps) (base * 4L + 2L) / 3L else base
    }

    fun isValid(maxDimension: Int, maxBytes: Long): Boolean {
        if (maxDimension <= 0 || maxBytes <= 0L) return false
        if (width !in 1..maxDimension || height !in 1..maxDimension) return false
        val bytes = requiredBytes()
        if (bytes <= 0L || bytes > maxBytes) return false
        return contentHash == null || contentHash.matches(Regex("[A-Fa-f0-9]{64}"))
    }
}

enum class Gles3TextureFilter { NEAREST, LINEAR, LINEAR_MIPMAP_LINEAR }
enum class Gles3TextureWrap { CLAMP_TO_EDGE, REPEAT, MIRRORED_REPEAT }

/** Sampler state is separate from texture storage so compatible materials can share it. */
data class Gles3SamplerDescriptor(
    val minFilter: Gles3TextureFilter = Gles3TextureFilter.LINEAR,
    val magFilter: Gles3TextureFilter = Gles3TextureFilter.LINEAR,
    val wrapU: Gles3TextureWrap = Gles3TextureWrap.CLAMP_TO_EDGE,
    val wrapV: Gles3TextureWrap = Gles3TextureWrap.CLAMP_TO_EDGE
) {
    fun isValid(textureHasMipmaps: Boolean): Boolean =
        (minFilter != Gles3TextureFilter.LINEAR_MIPMAP_LINEAR || textureHasMipmaps) &&
            magFilter != Gles3TextureFilter.LINEAR_MIPMAP_LINEAR
}

/**
 * Bounded GLES 3 texture/sampler owner. All methods must run on the current
 * EGL context thread. Uploads are control-plane work, never frame-loop work.
 *
 * CPU-side source data is deliberately not retained: callers own immutable
 * asset bytes and must re-upload them after onSurfaceCreated/context loss.
 */
class Gles3TextureStore(
    private val maxTextures: Int = 64,
    private val maxSamplers: Int = 16,
    private val maxTextureDimension: Int = 4096,
    private val maxGpuBytes: Long = 32L * 1024L * 1024L
) : AutoCloseable {
    private val ownerThreadId = Thread.currentThread().id
    private val textureIds = IntArray(maxTextures)
    private val textureGenerations = IntArray(maxTextures) { 1 }
    private val textureBytes = LongArray(maxTextures)
    private val textureMipmaps = BooleanArray(maxTextures)
    private val textureContentHashes = arrayOfNulls<String>(maxTextures)
    private val samplerIds = IntArray(maxSamplers)
    private val samplerGenerations = IntArray(maxSamplers) { 1 }
    private val samplerDescriptors = arrayOfNulls<Gles3SamplerDescriptor>(maxSamplers)
    private val maxTextureUnits: Int
    private val hardwareMaxTextureDimension: Int
    private var allocatedBytes = 0L
    private var closed = false

    init {
        require(maxTextures in 1..1023 && maxSamplers in 1..1023)
        require(maxTextureDimension in 1..16384 && maxGpuBytes > 0L)
        assertThread()
        val value = IntArray(1)
        GLES30.glGetIntegerv(GLES30.GL_MAX_COMBINED_TEXTURE_IMAGE_UNITS, value, 0)
        val reportedTextureUnits = value[0]
        GLES30.glGetIntegerv(GLES30.GL_MAX_TEXTURE_SIZE, value, 0)
        val reportedTextureDimension = value[0]
        require(reportedTextureUnits > 0 && reportedTextureDimension > 0) {
            "GLES driver reported invalid texture limits."
        }
        maxTextureUnits = reportedTextureUnits
        hardwareMaxTextureDimension = reportedTextureDimension
    }

    val residentBytes: Long get() = allocatedBytes

    /** Uploads tightly packed RGBA8 pixels from a direct buffer. */
    fun uploadRgba8(upload: Gles3TextureUpload, pixels: ByteBuffer): Int? {
        assertUsable()
        if (!upload.isValid(minOf(maxTextureDimension, hardwareMaxTextureDimension), maxGpuBytes)) return null
        val baseBytes = upload.width.toLong() * upload.height.toLong() * 4L
        if (pixels.remaining().toLong() != baseBytes || !pixels.isDirect) return null
        val required = upload.requiredBytes()
        if (required > maxGpuBytes - allocatedBytes) return null
        val slot = textureIds.indexOfFirst { it == 0 }
        if (slot < 0) return null

        val generated = IntArray(1)
        try {
            GLES30.glGenTextures(1, generated, 0)
            if (generated[0] == 0) return null
            GLES30.glBindTexture(GLES30.GL_TEXTURE_2D, generated[0])
            GLES30.glPixelStorei(GLES30.GL_UNPACK_ALIGNMENT, 1)
            GLES30.glTexImage2D(
                GLES30.GL_TEXTURE_2D, 0, GLES30.GL_RGBA8,
                upload.width, upload.height, 0, GLES30.GL_RGBA,
                GLES30.GL_UNSIGNED_BYTE, pixels.duplicate()
            )
            if (upload.generateMipmaps) GLES30.glGenerateMipmap(GLES30.GL_TEXTURE_2D)
            GLES30.glTexParameteri(
                GLES30.GL_TEXTURE_2D, GLES30.GL_TEXTURE_MIN_FILTER,
                if (upload.generateMipmaps) GLES30.GL_LINEAR_MIPMAP_LINEAR else GLES30.GL_LINEAR
            )
            GLES30.glTexParameteri(GLES30.GL_TEXTURE_2D, GLES30.GL_TEXTURE_MAG_FILTER, GLES30.GL_LINEAR)
            checkNoGlError("RGBA8 texture upload")
            textureIds[slot] = generated[0]
            textureBytes[slot] = required
            textureMipmaps[slot] = upload.generateMipmaps
            textureContentHashes[slot] = upload.contentHash
            allocatedBytes += required
            return encodeHandle(slot, textureGenerations[slot])
        } catch (failure: Exception) {
            if (generated[0] != 0) GLES30.glDeleteTextures(1, generated, 0)
            return null
        } finally {
            GLES30.glBindTexture(GLES30.GL_TEXTURE_2D, 0)
            GLES30.glPixelStorei(GLES30.GL_UNPACK_ALIGNMENT, 4)
        }
    }

    fun createSampler(descriptor: Gles3SamplerDescriptor): Int? {
        assertUsable()
        if (!descriptor.isValid(textureHasMipmaps = true)) return null
        val existing = samplerDescriptors.indexOfFirst { it == descriptor }
        if (existing >= 0) return encodeHandle(existing, samplerGenerations[existing])
        val slot = samplerIds.indexOfFirst { it == 0 }
        if (slot < 0) return null
        val generated = IntArray(1)
        try {
            GLES30.glGenSamplers(1, generated, 0)
            if (generated[0] == 0) return null
            GLES30.glSamplerParameteri(generated[0], GLES30.GL_TEXTURE_MIN_FILTER, descriptor.minFilter.toGl())
            GLES30.glSamplerParameteri(generated[0], GLES30.GL_TEXTURE_MAG_FILTER, descriptor.magFilter.toGl())
            GLES30.glSamplerParameteri(generated[0], GLES30.GL_TEXTURE_WRAP_S, descriptor.wrapU.toGl())
            GLES30.glSamplerParameteri(generated[0], GLES30.GL_TEXTURE_WRAP_T, descriptor.wrapV.toGl())
            checkNoGlError("sampler creation")
            samplerIds[slot] = generated[0]
            samplerDescriptors[slot] = descriptor
            return encodeHandle(slot, samplerGenerations[slot])
        } catch (failure: Exception) {
            if (generated[0] != 0) GLES30.glDeleteSamplers(1, generated, 0)
            return null
        }
    }

    /** Binds validated handles to a texture unit; invalid/stale handles fail closed. */
    fun bind(textureHandle: Int, samplerHandle: Int, textureUnit: Int): Boolean {
        assertUsable()
        if (textureUnit !in 0 until maxTextureUnits) return false
        val textureSlot = decodeSlot(textureHandle, textureIds.size) ?: return false
        val samplerSlot = decodeSlot(samplerHandle, samplerIds.size) ?: return false
        if (textureGenerations[textureSlot] != decodeGeneration(textureHandle) ||
            samplerGenerations[samplerSlot] != decodeGeneration(samplerHandle) ||
            textureIds[textureSlot] == 0 || samplerIds[samplerSlot] == 0 ||
            samplerDescriptors[samplerSlot]?.isValid(textureMipmaps[textureSlot]) != true) return false
        GLES30.glActiveTexture(GLES30.GL_TEXTURE0 + textureUnit)
        GLES30.glBindTexture(GLES30.GL_TEXTURE_2D, textureIds[textureSlot])
        GLES30.glBindSampler(textureUnit, samplerIds[samplerSlot])
        return GLES30.glGetError() == GLES30.GL_NO_ERROR
    }

    /** Returns the caller-supplied SHA-256 identity for diagnostics/cache coordination. */
    fun contentHash(handle: Int): String? {
        assertUsable()
        val slot = decodeSlot(handle, textureIds.size) ?: return null
        if (textureGenerations[slot] != decodeGeneration(handle) || textureIds[slot] == 0) return null
        return textureContentHashes[slot]
    }

    fun releaseTexture(handle: Int): Boolean {
        assertUsable()
        val slot = decodeSlot(handle, textureIds.size) ?: return false
        if (textureGenerations[slot] != decodeGeneration(handle) || textureIds[slot] == 0) return false
        GLES30.glDeleteTextures(1, intArrayOf(textureIds[slot]), 0)
        allocatedBytes -= textureBytes[slot]
        textureIds[slot] = 0
        textureBytes[slot] = 0L
        textureMipmaps[slot] = false
        textureContentHashes[slot] = null
        textureGenerations[slot] = nextGeneration(textureGenerations[slot])
        return true
    }

    fun releaseSampler(handle: Int): Boolean {
        assertUsable()
        val slot = decodeSlot(handle, samplerIds.size) ?: return false
        if (samplerGenerations[slot] != decodeGeneration(handle) || samplerIds[slot] == 0) return false
        GLES30.glDeleteSamplers(1, intArrayOf(samplerIds[slot]), 0)
        samplerIds[slot] = 0
        samplerDescriptors[slot] = null
        samplerGenerations[slot] = nextGeneration(samplerGenerations[slot])
        return true
    }

    override fun close() {
        assertThread()
        if (closed) return
        for (slot in textureIds.indices) {
            if (textureIds[slot] != 0) GLES30.glDeleteTextures(1, intArrayOf(textureIds[slot]), 0)
            textureIds[slot] = 0
            textureContentHashes[slot] = null
        }
        for (slot in samplerIds.indices) {
            if (samplerIds[slot] != 0) GLES30.glDeleteSamplers(1, intArrayOf(samplerIds[slot]), 0)
            samplerIds[slot] = 0
            samplerDescriptors[slot] = null
        }
        allocatedBytes = 0L
        closed = true
    }

    private fun assertUsable() {
        assertThread()
        check(!closed) { "GLES texture store is closed." }
    }

    private fun assertThread() {
        check(Thread.currentThread().id == ownerThreadId) {
            "GLES texture operation must run on the owning context thread."
        }
    }

    private fun encodeHandle(slot: Int, generation: Int): Int = (generation shl SLOT_BITS) or (slot + 1)
    private fun decodeSlot(handle: Int, limit: Int): Int? {
        if (handle <= 0) return null
        val encoded = handle and SLOT_MASK
        val slot = encoded - 1
        return if (encoded != 0 && slot in 0 until limit && decodeGeneration(handle) > 0) slot else null
    }
    private fun decodeGeneration(handle: Int): Int = handle ushr SLOT_BITS
    private fun nextGeneration(value: Int): Int = if (value >= MAX_GENERATION) 1 else value + 1

    private fun checkNoGlError(operation: String) {
        val error = GLES30.glGetError()
        check(error == GLES30.GL_NO_ERROR) { "GLES error 0x${error.toString(16)} during $operation." }
    }

    private fun Gles3TextureFilter.toGl(): Int = when (this) {
        Gles3TextureFilter.NEAREST -> GLES30.GL_NEAREST
        Gles3TextureFilter.LINEAR -> GLES30.GL_LINEAR
        Gles3TextureFilter.LINEAR_MIPMAP_LINEAR -> GLES30.GL_LINEAR_MIPMAP_LINEAR
    }

    private fun Gles3TextureWrap.toGl(): Int = when (this) {
        Gles3TextureWrap.CLAMP_TO_EDGE -> GLES30.GL_CLAMP_TO_EDGE
        Gles3TextureWrap.REPEAT -> GLES30.GL_REPEAT
        Gles3TextureWrap.MIRRORED_REPEAT -> GLES30.GL_MIRRORED_REPEAT
    }

    private companion object {
        const val SLOT_BITS = 10
        const val SLOT_MASK = (1 shl SLOT_BITS) - 1
        const val MAX_GENERATION = (1 shl (31 - SLOT_BITS)) - 1
    }
}
