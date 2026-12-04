package com.example.engine

import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.zip.CRC32

/**
 * Bounded S3D1 scene snapshot codec. Records are parent-before-child so decoding
 * can rebuild SceneGraph3D in one pass. Call only during load/save, never per frame.
 */
data class SceneNodeRecord(
    val id: String,
    val name: String,
    val parentId: String?,
    val px: Float = 0f, val py: Float = 0f, val pz: Float = 0f,
    val qx: Float = 0f, val qy: Float = 0f, val qz: Float = 0f, val qw: Float = 1f,
    val sx: Float = 1f, val sy: Float = 1f, val sz: Float = 1f
)

data class SceneDecodeResult(val nodes: List<SceneNodeRecord>?, val error: String?) {
    val valid: Boolean get() = nodes != null && error == null
}

object SceneSerializationCodec {
    const val HEADER_BYTES = 16
    const val VERSION = 1
    const val MAX_NODES = 512
    const val MAX_BYTES = 1024 * 1024
    private const val RECORD_FIXED_BYTES = 44
    private val MAGIC = byteArrayOf(0x53, 0x33, 0x44, 0x31) // S3D1

    fun encode(nodes: List<SceneNodeRecord>): ByteArray? {
        if (nodes.size > MAX_NODES) return null
        val ids = HashSet<String>(nodes.size)
        var payloadBytes = 0
        for (node in nodes) {
            val idBytes = node.id.toByteArray(Charsets.UTF_8)
            val nameBytes = node.name.toByteArray(Charsets.UTF_8)
            val parentBytes = node.parentId?.toByteArray(Charsets.UTF_8) ?: ByteArray(0)
            if (!validNode(node) || idBytes.size !in 1..64 || nameBytes.size !in 1..255 ||
                parentBytes.size > 64 || (node.parentId != null && node.parentId !in ids) ||
                !ids.add(node.id)) return null
            payloadBytes += RECORD_FIXED_BYTES + idBytes.size + nameBytes.size + parentBytes.size
            if (payloadBytes > MAX_BYTES - HEADER_BYTES) return null
        }
        val output = ByteBuffer.allocate(HEADER_BYTES + payloadBytes).order(ByteOrder.LITTLE_ENDIAN)
        output.put(MAGIC)
        output.putShort(VERSION.toShort())
        output.putShort(nodes.size.toShort())
        output.putInt(payloadBytes)
        output.putInt(0) // CRC is patched after writing records.
        for (node in nodes) {
            val id = node.id.toByteArray(Charsets.UTF_8)
            val name = node.name.toByteArray(Charsets.UTF_8)
            val parent = node.parentId?.toByteArray(Charsets.UTF_8) ?: ByteArray(0)
            output.put(id.size.toByte()); output.put(name.size.toByte())
            output.put(parent.size.toByte()); output.put(0)
            output.putFloat(node.px); output.putFloat(node.py); output.putFloat(node.pz)
            output.putFloat(node.qx); output.putFloat(node.qy); output.putFloat(node.qz); output.putFloat(node.qw)
            output.putFloat(node.sx); output.putFloat(node.sy); output.putFloat(node.sz)
            output.put(id); output.put(name); output.put(parent)
        }
        val bytes = output.array()
        val crc = CRC32().apply { update(bytes, HEADER_BYTES, payloadBytes) }.value
        ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN).putInt(12, crc.toInt())
        return bytes
    }

    fun decode(bytes: ByteArray): SceneDecodeResult {
        fun invalid(reason: String) = SceneDecodeResult(null, reason)
        if (bytes.size < HEADER_BYTES) return invalid("Truncated S3D1 header.")
        if (bytes.size > MAX_BYTES) return invalid("Scene exceeds size limit.")
        for (i in MAGIC.indices) if (bytes[i] != MAGIC[i]) return invalid("Invalid S3D1 magic.")
        val input = ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN)
        input.position(4)
        val version = input.short.toInt() and 0xffff
        if (version != VERSION) return invalid("Unsupported S3D1 version.")
        val count = input.short.toInt() and 0xffff
        if (count > MAX_NODES) return invalid("Scene node count exceeds limit.")
        val payloadLength = input.int
        val expectedCrc = input.int.toLong() and 0xffffffffL
        if (payloadLength < 0 || HEADER_BYTES.toLong() + payloadLength != bytes.size.toLong()) {
            return invalid("Scene payload length mismatch.")
        }
        val actualCrc = CRC32().apply { update(bytes, HEADER_BYTES, payloadLength) }.value
        if (actualCrc != expectedCrc) return invalid("Scene checksum mismatch.")
        val nodes = ArrayList<SceneNodeRecord>(count)
        val ids = HashSet<String>(count)
        repeat(count) {
            if (input.remaining() < RECORD_FIXED_BYTES) return invalid("Truncated scene node.")
            val idLength = input.get().toInt() and 0xff
            val nameLength = input.get().toInt() and 0xff
            val parentLength = input.get().toInt() and 0xff
            if (input.get().toInt() != 0) return invalid("Unknown scene node flags.")
            val px = input.float; val py = input.float; val pz = input.float
            val qx = input.float; val qy = input.float; val qz = input.float; val qw = input.float
            val sx = input.float; val sy = input.float; val sz = input.float
            val stringBytes = idLength + nameLength + parentLength
            if (idLength !in 1..64 || nameLength !in 1..255 || parentLength !in 0..64 ||
                input.remaining() < stringBytes) return invalid("Invalid scene string lengths.")
            val idData = ByteArray(idLength); input.get(idData)
            val nameData = ByteArray(nameLength); input.get(nameData)
            val parentData = ByteArray(parentLength); input.get(parentData)
            val id = idData.toString(Charsets.UTF_8)
            val name = nameData.toString(Charsets.UTF_8)
            val parent = if (parentLength == 0) null else parentData.toString(Charsets.UTF_8)
            val node = SceneNodeRecord(id, name, parent, px, py, pz, qx, qy, qz, qw, sx, sy, sz)
            if (!validNode(node) || (parent != null && parent !in ids) || !ids.add(id)) {
                return invalid("Invalid, duplicate, or forward-referenced scene node.")
            }
            nodes.add(node)
        }
        if (input.hasRemaining()) return invalid("Unexpected trailing scene bytes.")
        return SceneDecodeResult(nodes, null)
    }

    private fun validNode(node: SceneNodeRecord): Boolean {
        if (!node.id.matches(Regex("[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}")) ||
            node.name.isBlank() || node.name.length > 96) return false
        if (node.parentId != null && !node.parentId.matches(Regex("[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}"))) return false
        val values = floatArrayOf(node.px, node.py, node.pz, node.qx, node.qy, node.qz, node.qw, node.sx, node.sy, node.sz)
        if (values.any { !it.isFinite() }) return false
        if (kotlin.math.abs(node.px) > 1_000_000f || kotlin.math.abs(node.py) > 1_000_000f ||
            kotlin.math.abs(node.pz) > 1_000_000f || kotlin.math.abs(node.sx) > 1_000f ||
            kotlin.math.abs(node.sy) > 1_000f || kotlin.math.abs(node.sz) > 1_000f) return false
        val q = node.qx * node.qx + node.qy * node.qy + node.qz * node.qz + node.qw * node.qw
        return q.isFinite() && q > 1e-16f
    }
}
