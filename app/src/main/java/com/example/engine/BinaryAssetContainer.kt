package com.example.engine

import java.util.zip.CRC32

enum class BinaryAssetType(val wireId: Int) {
    MESH(1),
    TEXTURE(2),
    MATERIAL(3),
    AUDIO(4),
    ANIMATION(5),
    SCENE(6),
    BYTECODE(7);

    companion object {
        fun fromWireId(id: Int): BinaryAssetType? = when (id) {
            1 -> MESH
            2 -> TEXTURE
            3 -> MATERIAL
            4 -> AUDIO
            5 -> ANIMATION
            6 -> SCENE
            7 -> BYTECODE
            else -> null
        }
    }
}

data class BinaryAssetHeader(
    val version: Int,
    val type: BinaryAssetType,
    val flags: Int,
    val payloadLength: Int,
    val payloadCrc32: Long
)

data class BinaryAssetInspection(
    val header: BinaryAssetHeader?,
    val error: String?
) {
    val valid: Boolean get() = header != null && error == null
}

/**
 * MGB3 portable binary asset envelope.
 *
 * Wire format (little-endian, 20-byte header):
 * magic[4], version[u16], type[u16], flags[u32], payloadBytes[u32], crc32[u32].
 * This is an authoring/import/export container, not a per-frame serialization API.
 */
object BinaryAssetContainer {
    const val HEADER_BYTES = 20
    const val VERSION = 1
    const val DEFAULT_MAX_PAYLOAD_BYTES = 16 * 1024 * 1024
    const val FLAG_COMPRESSED = 1
    const val FLAG_STREAMABLE = 2
    private const val ALLOWED_FLAGS = FLAG_COMPRESSED or FLAG_STREAMABLE
    private val MAGIC = byteArrayOf(0x4d, 0x47, 0x42, 0x33) // MGB3

    /** Returns null for invalid metadata or payloads exceeding the configured bound. */
    fun encode(
        type: BinaryAssetType,
        payload: ByteArray,
        flags: Int = 0,
        maxPayloadBytes: Int = DEFAULT_MAX_PAYLOAD_BYTES
    ): ByteArray? {
        if (maxPayloadBytes !in 0..DEFAULT_MAX_PAYLOAD_BYTES ||
            payload.size > maxPayloadBytes ||
            flags < 0 || (flags and ALLOWED_FLAGS.inv()) != 0) return null
        val crc = checksum(payload, 0, payload.size)
        val result = ByteArray(HEADER_BYTES + payload.size)
        for (i in MAGIC.indices) result[i] = MAGIC[i]
        writeU16(result, 4, VERSION)
        writeU16(result, 6, type.wireId)
        writeU32(result, 8, flags.toLong())
        writeU32(result, 12, payload.size.toLong())
        writeU32(result, 16, crc)
        payload.copyInto(result, HEADER_BYTES)
        return result
    }

    /** Validates the complete envelope and checksum without copying payload bytes. */
    fun inspect(
        container: ByteArray,
        maxPayloadBytes: Int = DEFAULT_MAX_PAYLOAD_BYTES
    ): BinaryAssetInspection {
        fun invalid(message: String) = BinaryAssetInspection(null, message)
        if (maxPayloadBytes !in 0..DEFAULT_MAX_PAYLOAD_BYTES) return invalid("Invalid payload limit.")
        if (container.size < HEADER_BYTES) return invalid("Truncated MGB3 header.")
        for (i in MAGIC.indices) if (container[i] != MAGIC[i]) return invalid("Invalid MGB3 magic.")
        val version = readU16(container, 4)
        if (version != VERSION) return invalid("Unsupported MGB3 version.")
        val type = BinaryAssetType.fromWireId(readU16(container, 6))
            ?: return invalid("Unknown asset type.")
        val flagsLong = readU32(container, 8)
        if (flagsLong > Int.MAX_VALUE.toLong()) return invalid("Unsupported flags.")
        val flags = flagsLong.toInt()
        if ((flags and ALLOWED_FLAGS.inv()) != 0) return invalid("Unknown asset flags.")
        val payloadLengthLong = readU32(container, 12)
        if (payloadLengthLong > maxPayloadBytes.toLong()) return invalid("Payload exceeds configured limit.")
        if (payloadLengthLong > Int.MAX_VALUE.toLong()) return invalid("Payload length overflow.")
        val payloadLength = payloadLengthLong.toInt()
        if (container.size.toLong() != HEADER_BYTES.toLong() + payloadLengthLong) {
            return invalid("Container length does not match header.")
        }
        val expectedCrc = readU32(container, 16)
        val actualCrc = checksum(container, HEADER_BYTES, payloadLength)
        if (actualCrc != expectedCrc) return invalid("Payload checksum mismatch.")
        return BinaryAssetInspection(
            BinaryAssetHeader(version, type, flags, payloadLength, expectedCrc),
            null
        )
    }

    /** Copies the validated payload into an exactly-sized caller-owned destination. */
    fun copyPayload(container: ByteArray, destination: ByteArray): Boolean {
        val inspection = inspect(container)
        val header = inspection.header ?: return false
        if (!inspection.valid || destination.size != header.payloadLength) return false
        container.copyInto(destination, 0, HEADER_BYTES, container.size)
        return true
    }

    private fun checksum(bytes: ByteArray, offset: Int, length: Int): Long {
        val crc = CRC32()
        crc.update(bytes, offset, length)
        return crc.value
    }

    private fun writeU16(target: ByteArray, offset: Int, value: Int) {
        target[offset] = value.toByte()
        target[offset + 1] = (value ushr 8).toByte()
    }

    private fun writeU32(target: ByteArray, offset: Int, value: Long) {
        for (i in 0..3) target[offset + i] = (value ushr (i * 8)).toByte()
    }

    private fun readU16(source: ByteArray, offset: Int): Int =
        (source[offset].toInt() and 0xff) or
            ((source[offset + 1].toInt() and 0xff) shl 8)

    private fun readU32(source: ByteArray, offset: Int): Long =
        (source[offset].toLong() and 0xffL) or
            ((source[offset + 1].toLong() and 0xffL) shl 8) or
            ((source[offset + 2].toLong() and 0xffL) shl 16) or
            ((source[offset + 3].toLong() and 0xffL) shl 24)
}
