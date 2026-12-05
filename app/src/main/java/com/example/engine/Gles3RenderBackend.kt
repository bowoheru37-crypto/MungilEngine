package com.example.engine

import android.opengl.GLES30
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.FloatBuffer
import java.nio.ShortBuffer

/**
 * Minimal real GLES 3.0 backend vertical slice.
 *
 * Upload and lifecycle methods must run with this backend's EGL context current.
 * The first slice intentionally supports position-only Float32 meshes and flat
 * unlit materials; unsupported layouts fail closed instead of being misrendered.
 * It draws compatible submissions in order but does not yet use GPU instancing.
 */
class Gles3RenderBackend(
    private val maxMeshes: Int = 128,
    private val maxMaterials: Int = 64
) : RenderBackend3D, AutoCloseable {
    private data class GpuMesh(val vertexBuffer: Int, val indexBuffer: Int, val indexCount: Int)

    private val ownerThreadId = Thread.currentThread().id
    private val meshes = arrayOfNulls<GpuMesh>(maxMeshes)
    private val meshGenerations = IntArray(maxMeshes) { 1 }
    private val materialGenerations = IntArray(maxMaterials) { 1 }
    private val materialColors = Array(maxMaterials) { FloatArray(4) }
    private val materialUsed = BooleanArray(maxMaterials)
    private val modelScratch = Mat4f()
    private val mvpScratch = Mat4f()
    private val matrixScratch = FloatArray(16)
    private val program: Int
    private val mvpLocation: Int
    private val colorLocation: Int
    private val positionLocation: Int
    private var viewportWidth = 1
    private var viewportHeight = 1
    private var frameOpen = false
    private var closed = false

    override val capabilities: RendererCapabilities3D

    init {
        require(maxMeshes in 1..MAX_HANDLE_SLOTS && maxMaterials in 1..MAX_HANDLE_SLOTS)
        assertContextThread()
        val limits = IntArray(1)
        GLES30.glGetIntegerv(GLES30.GL_MAX_TEXTURE_SIZE, limits, 0)
        val maxTexture = limits[0]
        GLES30.glGetIntegerv(GLES30.GL_MAX_VERTEX_ATTRIBS, limits, 0)
        val maxAttributes = limits[0]
        GLES30.glGetIntegerv(GLES30.GL_MAX_COMBINED_TEXTURE_IMAGE_UNITS, limits, 0)
        val maxTextureUnits = limits[0]
        val hardware = Gles3HardwareLimits.from(maxTexture, maxAttributes, maxTextureUnits)
            ?: error("GLES driver reported invalid hardware limits.")
        capabilities = RendererCapabilities3D(
            backendName = "OpenGL ES 3.0",
            maxTextureSize = hardware.maxTextureSize,
            maxVertexAttributes = hardware.maxVertexAttributes,
            supportsDepthTexture = false,
            supportsInstancing = false,
            supportsUIntIndices = false
        )
        program = createProgram(VERTEX_SHADER, FRAGMENT_SHADER)
        positionLocation = GLES30.glGetAttribLocation(program, "aPosition")
        mvpLocation = GLES30.glGetUniformLocation(program, "uMvp")
        colorLocation = GLES30.glGetUniformLocation(program, "uColor")
        if (positionLocation < 0 || mvpLocation < 0 || colorLocation < 0) {
            GLES30.glDeleteProgram(program)
            error("GLES shader interface is incomplete.")
        }
        GLES30.glEnable(GLES30.GL_DEPTH_TEST)
        GLES30.glDepthFunc(GLES30.GL_LEQUAL)
    }

    /** Must be called after EGL surface creation/resize on the owning GL thread. */
    fun resize(width: Int, height: Int) {
        assertUsable()
        require(width > 0 && height > 0 && width <= capabilities.maxTextureSize * 4 &&
            height <= capabilities.maxTextureSize * 4)
        viewportWidth = width
        viewportHeight = height
        GLES30.glViewport(0, 0, width, height)
    }

    /**
     * Uploads a position-only triangle mesh. Returns a stable positive handle,
     * or null when input/capacity/GLES allocation is invalid.
     */
    fun uploadPositionMesh(vertices: FloatArray, indices: ShortArray): Int? {
        assertUsable()
        if (vertices.isEmpty() || vertices.size % 3 != 0 || indices.isEmpty() ||
            indices.size % 3 != 0 || vertices.size > MAX_VERTEX_FLOATS ||
            indices.size > MAX_INDICES) return null
        val vertexCount = vertices.size / 3
        for (value in vertices) if (!value.isFinite()) return null
        for (index in indices) if ((index.toInt() and 0xffff) >= vertexCount) return null
        val slot = meshes.indexOfFirst { it == null }
        if (slot < 0) return null

        val vertexBuffer = IntArray(1)
        val indexBuffer = IntArray(1)
        try {
            val vertexData: FloatBuffer = ByteBuffer.allocateDirect(vertices.size * 4)
                .order(ByteOrder.nativeOrder()).asFloatBuffer().put(vertices).apply { position(0) }
            val indexData: ShortBuffer = ByteBuffer.allocateDirect(indices.size * 2)
                .order(ByteOrder.nativeOrder()).asShortBuffer().put(indices).apply { position(0) }
            GLES30.glGenBuffers(1, vertexBuffer, 0)
            GLES30.glGenBuffers(1, indexBuffer, 0)
            check(vertexBuffer[0] != 0 && indexBuffer[0] != 0) { "GLES buffer allocation failed." }
            GLES30.glBindBuffer(GLES30.GL_ARRAY_BUFFER, vertexBuffer[0])
            GLES30.glBufferData(GLES30.GL_ARRAY_BUFFER, vertices.size * 4, vertexData, GLES30.GL_STATIC_DRAW)
            GLES30.glBindBuffer(GLES30.GL_ELEMENT_ARRAY_BUFFER, indexBuffer[0])
            GLES30.glBufferData(GLES30.GL_ELEMENT_ARRAY_BUFFER, indices.size * 2, indexData, GLES30.GL_STATIC_DRAW)
            checkNoGlError("mesh upload")
            meshes[slot] = GpuMesh(vertexBuffer[0], indexBuffer[0], indices.size)
            return encodeHandle(slot, meshGenerations[slot])
        } catch (failure: Exception) {
            if (vertexBuffer[0] != 0) GLES30.glDeleteBuffers(1, vertexBuffer, 0)
            if (indexBuffer[0] != 0) GLES30.glDeleteBuffers(1, indexBuffer, 0)
            return null
        } finally {
            GLES30.glBindBuffer(GLES30.GL_ARRAY_BUFFER, 0)
            GLES30.glBindBuffer(GLES30.GL_ELEMENT_ARRAY_BUFFER, 0)
        }
    }

    /** Flat linear RGBA material. Input is copied; caller arrays are never retained. */
    fun createFlatMaterial(r: Float, g: Float, b: Float, a: Float = 1f): Int? {
        assertUsable()
        if (!r.isFinite() || !g.isFinite() || !b.isFinite() || !a.isFinite()) return null
        val slot = materialUsed.indexOfFirst { !it }
        if (slot < 0) return null
        materialColors[slot][0] = r.coerceIn(0f, 1f)
        materialColors[slot][1] = g.coerceIn(0f, 1f)
        materialColors[slot][2] = b.coerceIn(0f, 1f)
        materialColors[slot][3] = a.coerceIn(0f, 1f)
        materialUsed[slot] = true
        return encodeHandle(slot, materialGenerations[slot])
    }

    fun releaseMesh(handle: Int): Boolean {
        assertUsable()
        val slot = decodeSlot(handle, meshes.size) ?: return false
        if (decodeGeneration(handle) != meshGenerations[slot]) return false
        val mesh = meshes[slot] ?: return false
        GLES30.glDeleteBuffers(1, intArrayOf(mesh.vertexBuffer), 0)
        GLES30.glDeleteBuffers(1, intArrayOf(mesh.indexBuffer), 0)
        meshes[slot] = null
        meshGenerations[slot] = nextGeneration(meshGenerations[slot])
        return true
    }

    fun releaseMaterial(handle: Int): Boolean {
        assertUsable()
        val slot = decodeSlot(handle, materialUsed.size) ?: return false
        if (decodeGeneration(handle) != materialGenerations[slot] || !materialUsed[slot]) return false
        materialUsed[slot] = false
        materialGenerations[slot] = nextGeneration(materialGenerations[slot])
        materialColors[slot].fill(0f)
        return true
    }

    override fun beginFrame(clearR: Float, clearG: Float, clearB: Float, clearA: Float, clearDepth: Float) {
        assertUsable()
        check(!frameOpen) { "GLES frame is already open." }
        require(clearR.isFinite() && clearG.isFinite() && clearB.isFinite() &&
            clearA.isFinite() && clearDepth.isFinite())
        GLES30.glViewport(0, 0, viewportWidth, viewportHeight)
        GLES30.glClearColor(clearR.coerceIn(0f, 1f), clearG.coerceIn(0f, 1f),
            clearB.coerceIn(0f, 1f), clearA.coerceIn(0f, 1f))
        GLES30.glClearDepthf(clearDepth.coerceIn(0f, 1f))
        GLES30.glClear(GLES30.GL_COLOR_BUFFER_BIT or GLES30.GL_DEPTH_BUFFER_BIT)
        GLES30.glUseProgram(program)
        checkNoGlError("frame begin")
        frameOpen = true
    }

    override fun drawBatch(
        meshHandle: Int,
        materialHandle: Int,
        modelMatrices: FloatArray,
        matrixOffset: Int,
        instanceCount: Int,
        camera: Camera3D
    ) {
        assertUsable()
        check(frameOpen) { "drawBatch requires an open frame." }
        val meshSlot = decodeSlot(meshHandle, meshes.size) ?: return
        if (decodeGeneration(meshHandle) != meshGenerations[meshSlot]) return
        val mesh = meshes[meshSlot] ?: return
        val materialSlot = decodeSlot(materialHandle, materialUsed.size) ?: return
        if (decodeGeneration(materialHandle) != materialGenerations[materialSlot] || !materialUsed[materialSlot]) return
        if (instanceCount <= 0 || matrixOffset < 0 ||
            matrixOffset.toLong() + instanceCount.toLong() * 16L > modelMatrices.size.toLong()) return

        try {
            GLES30.glBindBuffer(GLES30.GL_ARRAY_BUFFER, mesh.vertexBuffer)
            GLES30.glBindBuffer(GLES30.GL_ELEMENT_ARRAY_BUFFER, mesh.indexBuffer)
            GLES30.glEnableVertexAttribArray(positionLocation)
            GLES30.glVertexAttribPointer(positionLocation, 3, GLES30.GL_FLOAT, false, 12, 0)
            val color = materialColors[materialSlot]
            GLES30.glUniform4f(colorLocation, color[0], color[1], color[2], color[3])

            repeat(instanceCount) { instance ->
                val offset = matrixOffset + instance * 16
                modelMatrices.copyInto(modelScratch.values, 0, offset, offset + 16)
                Mat4f.multiply(mvpScratch, camera.viewProjectionMatrix, modelScratch)
                mvpScratch.values.copyInto(matrixScratch)
                GLES30.glUniformMatrix4fv(mvpLocation, 1, false, matrixScratch, 0)
                GLES30.glDrawElements(GLES30.GL_TRIANGLES, mesh.indexCount, GLES30.GL_UNSIGNED_SHORT, 0)
            }
            checkNoGlError("mesh draw")
        } finally {
            GLES30.glDisableVertexAttribArray(positionLocation)
            GLES30.glBindBuffer(GLES30.GL_ARRAY_BUFFER, 0)
            GLES30.glBindBuffer(GLES30.GL_ELEMENT_ARRAY_BUFFER, 0)
        }
    }

    override fun endFrame() {
        assertUsable()
        check(frameOpen) { "No GLES frame is open." }
        try {
            GLES30.glUseProgram(0)
            GLES30.glBindBuffer(GLES30.GL_ARRAY_BUFFER, 0)
            GLES30.glBindBuffer(GLES30.GL_ELEMENT_ARRAY_BUFFER, 0)
            checkNoGlError("frame end")
        } finally {
            frameOpen = false
        }
    }

    /** Release all context-owned objects before EGL context destruction. */
    override fun close() {
        assertContextThread()
        if (closed) return
        if (frameOpen) {
            GLES30.glUseProgram(0)
            frameOpen = false
        }
        meshes.forEachIndexed { index, mesh ->
            if (mesh != null) {
                GLES30.glDeleteBuffers(1, intArrayOf(mesh.vertexBuffer), 0)
                GLES30.glDeleteBuffers(1, intArrayOf(mesh.indexBuffer), 0)
                meshes[index] = null
            }
        }
        GLES30.glDeleteProgram(program)
        closed = true
    }

    private fun encodeHandle(slot: Int, generation: Int): Int = (generation shl HANDLE_SLOT_BITS) or (slot + 1)

    private fun decodeSlot(handle: Int, limit: Int): Int? {
        if (handle <= 0) return null
        val encodedSlot = handle and HANDLE_SLOT_MASK
        val slot = encodedSlot - 1
        if (encodedSlot == 0 || slot !in 0 until limit || decodeGeneration(handle) <= 0) return null
        return slot
    }

    private fun decodeGeneration(handle: Int): Int = handle ushr HANDLE_SLOT_BITS

    private fun nextGeneration(current: Int): Int =
        if (current >= MAX_HANDLE_GENERATION) 1 else current + 1

    private fun assertUsable() {
        assertContextThread()
        check(!closed) { "GLES backend is closed." }
    }

    private fun assertContextThread() {
        check(Thread.currentThread().id == ownerThreadId) {
            "GLES operation called from a thread other than the owning context thread."
        }
    }

    private fun checkNoGlError(operation: String) {
        val error = GLES30.glGetError()
        check(error == GLES30.GL_NO_ERROR) { "GLES error 0x${error.toString(16)} during $operation." }
    }

    private fun compileShader(type: Int, source: String): Int {
        val shader = GLES30.glCreateShader(type)
        check(shader != 0) { "Unable to create GLES shader." }
        GLES30.glShaderSource(shader, source)
        GLES30.glCompileShader(shader)
        val status = IntArray(1)
        GLES30.glGetShaderiv(shader, GLES30.GL_COMPILE_STATUS, status, 0)
        if (status[0] == 0) {
            val log = GLES30.glGetShaderInfoLog(shader)
            GLES30.glDeleteShader(shader)
            error("GLES shader compilation failed: $log")
        }
        return shader
    }

    private fun createProgram(vertexSource: String, fragmentSource: String): Int {
        val vertex = compileShader(GLES30.GL_VERTEX_SHADER, vertexSource)
        val fragment = try { compileShader(GLES30.GL_FRAGMENT_SHADER, fragmentSource) }
            catch (failure: Exception) { GLES30.glDeleteShader(vertex); throw failure }
        val linked = GLES30.glCreateProgram()
        if (linked == 0) {
            GLES30.glDeleteShader(vertex)
            GLES30.glDeleteShader(fragment)
            error("Unable to create GLES program.")
        }
        try {
            GLES30.glAttachShader(linked, vertex)
            GLES30.glAttachShader(linked, fragment)
            GLES30.glLinkProgram(linked)
            val status = IntArray(1)
            GLES30.glGetProgramiv(linked, GLES30.GL_LINK_STATUS, status, 0)
            check(status[0] != 0) { "GLES program link failed: ${GLES30.glGetProgramInfoLog(linked)}" }
            return linked
        } catch (failure: Exception) {
            GLES30.glDeleteProgram(linked)
            throw failure
        } finally {
            GLES30.glDeleteShader(vertex)
            GLES30.glDeleteShader(fragment)
        }
    }

    companion object {
        private const val HANDLE_SLOT_BITS = 10
        private const val HANDLE_SLOT_MASK = (1 shl HANDLE_SLOT_BITS) - 1
        private const val MAX_HANDLE_SLOTS = HANDLE_SLOT_MASK
        private const val MAX_HANDLE_GENERATION = (1 shl (31 - HANDLE_SLOT_BITS)) - 1
        private const val MAX_VERTEX_FLOATS = 3 * 65_535
        private const val MAX_INDICES = 196_605
        private const val VERTEX_SHADER = """
            #version 300 es
            precision highp float;
            layout(location = 0) in vec3 aPosition;
            uniform mat4 uMvp;
            void main() { gl_Position = uMvp * vec4(aPosition, 1.0); }
        """.trimIndent()
        private const val FRAGMENT_SHADER = """
            #version 300 es
            precision mediump float;
            uniform vec4 uColor;
            out vec4 fragColor;
            void main() { fragColor = uColor; }
        """.trimIndent()
    }
}
