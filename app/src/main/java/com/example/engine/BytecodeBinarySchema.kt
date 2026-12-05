package com.example.engine

/**
 * MBC1 portable bytecode payload.
 *
 * Little-endian wire layout:
 * magic[4], version[u16], flags[u16], instructionCount[u32], reserved[u32],
 * followed by instructionCount unsigned 16-bit words.
 *
 * MBC1 is wrapped by MGB3 when persisted as a project asset. It is never
 * interpreted as native machine code and cannot execute outside BytecodeVm.
 */
data class BytecodeBinaryInspection(
    val valid: Boolean,
    val instructionCount: Int,
    val error: String?
)

data class BytecodeBinaryDecodeResult(
    val instructions: IntArray?,
    val error: String?
) {
    val valid: Boolean get() = instructions != null && error == null
}

object BytecodeBinarySchema {
    const val HEADER_BYTES = 16
    const val VERSION = 1
    const val MAX_INSTRUCTIONS = BytecodeVm.MAX_PROGRAM_WORDS
    const val MAX_PAYLOAD_BYTES = HEADER_BYTES + MAX_INSTRUCTIONS * 2
    private val MAGIC = byteArrayOf(0x4d, 0x42, 0x43, 0x31) // MBC1

    /** Returns null for invalid programs rather than serializing unverifiable instructions. */
    fun encode(instructions: IntArray): ByteArray? {
        if (instructions.size > MAX_INSTRUCTIONS ||
            !BytecodeVm.verifyBytecode(instructions).valid) return null
        val result = ByteArray(HEADER_BYTES + instructions.size * 2)
        MAGIC.copyInto(result, 0)
        writeU16(result, 4, VERSION)
        writeU16(result, 6, 0)
        writeU32(result, 8, instructions.size.toLong())
        writeU32(result, 12, 0L)
        var offset = HEADER_BYTES
        for (word in instructions) {
            writeU16(result, offset, word)
            offset += 2
        }
        return result
    }

    /**
     * Performs structural and opcode validation. The validated instruction array is
     * retained by the result so decode() never allocates and validates the same program twice.
     */
    private fun decodeValidated(payload: ByteArray): BytecodeBinaryDecodeResult {
        fun invalid(reason: String) = BytecodeBinaryDecodeResult(null, reason)
        if (payload.size < HEADER_BYTES) return invalid("Truncated MBC1 header.")
        if (payload.size > MAX_PAYLOAD_BYTES) return invalid("MBC1 payload exceeds limit.")
        for (i in MAGIC.indices) if (payload[i] != MAGIC[i]) return invalid("Invalid MBC1 magic.")
        if (readU16(payload, 4) != VERSION) return invalid("Unsupported MBC1 version.")
        if (readU16(payload, 6) != 0) return invalid("Unknown MBC1 flags.")
        val countLong = readU32(payload, 8)
        if (countLong > MAX_INSTRUCTIONS.toLong()) return invalid("MBC1 instruction count exceeds limit.")
        if (readU32(payload, 12) != 0L) return invalid("MBC1 reserved field must be zero.")
        val expectedSize = HEADER_BYTES.toLong() + countLong * 2L
        if (expectedSize != payload.size.toLong()) return invalid("MBC1 payload length mismatch.")

        val instructions = IntArray(countLong.toInt())
        var offset = HEADER_BYTES
        for (index in instructions.indices) {
            instructions[index] = readU16(payload, offset)
            offset += 2
        }
        val validation = BytecodeVm.verifyBytecode(instructions)
        if (!validation.valid) {
            return invalid(validation.errors.firstOrNull() ?: "Invalid bytecode.")
        }
        return BytecodeBinaryDecodeResult(instructions, null)
    }

    /** Validates the full payload and all opcodes without exposing executable native code. */
    fun inspect(payload: ByteArray): BytecodeBinaryInspection {
        val decoded = decodeValidated(payload)
        val instructions = decoded.instructions
        return BytecodeBinaryInspection(
            valid = decoded.valid,
            instructionCount = instructions?.size ?: 0,
            error = decoded.error
        )
    }

    /** Decodes after complete validation, with one bounded instruction-array allocation. */
    fun decode(payload: ByteArray): BytecodeBinaryDecodeResult = decodeValidated(payload)

    /** Wraps MBC1 in the existing MGB3 asset envelope with CRC32 integrity. */
    fun encodeAsset(instructions: IntArray): ByteArray? {
        val payload = encode(instructions) ?: return null
        return BinaryAssetContainer.encode(BinaryAssetType.BYTECODE, payload, maxPayloadBytes = MAX_PAYLOAD_BYTES)
    }

    /** Validates MGB3 type, size and CRC before decoding MBC1 instructions. */
    fun decodeAsset(container: ByteArray): BytecodeBinaryDecodeResult {
        val envelope = BinaryAssetContainer.inspect(container, maxPayloadBytes = MAX_PAYLOAD_BYTES)
        val header = envelope.header
            ?: return BytecodeBinaryDecodeResult(null, envelope.error ?: "Invalid MGB3 envelope.")
        if (header.type != BinaryAssetType.BYTECODE) {
            return BytecodeBinaryDecodeResult(null, "MGB3 asset is not bytecode.")
        }
        val payload = ByteArray(header.payloadLength)
        if (!BinaryAssetContainer.copyPayload(container, payload)) {
            return BytecodeBinaryDecodeResult(null, "Unable to copy validated bytecode payload.")
        }
        return decode(payload)
    }

    private fun writeU16(target: ByteArray, offset: Int, value: Int) {
        target[offset] = value.toByte()
        target[offset + 1] = (value ushr 8).toByte()
    }

    private fun writeU32(target: ByteArray, offset: Int, value: Long) {
        for (index in 0..3) target[offset + index] = (value ushr (index * 8)).toByte()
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
