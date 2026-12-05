package com.example.engine

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class BytecodeBinarySchemaTest {
    @Test
    fun roundTripsVmProgramThroughMbc1AndMgb3() {
        val compiled = BytecodeVm.compileBytecode("SET 12\nADD 5\nSPAWN 2\nEND")
        assertTrue(compiled.errors.isEmpty())

        val payload = BytecodeBinarySchema.encode(compiled.instructions)
        assertNotNull(payload)
        val inspection = BytecodeBinarySchema.inspect(payload!!)
        assertTrue(inspection.valid)
        assertEquals(compiled.instructions.size, inspection.instructionCount)
        val decoded = BytecodeBinarySchema.decode(payload)
        assertTrue(decoded.valid)
        assertTrue(compiled.instructions.contentEquals(decoded.instructions!!))

        val asset = BytecodeBinarySchema.encodeAsset(compiled.instructions)
        assertNotNull(asset)
        val fromAsset = BytecodeBinarySchema.decodeAsset(asset!!)
        assertTrue(fromAsset.valid)
        val execution = BytecodeVm.runBytecodeVm(fromAsset.instructions!!)
        assertTrue(execution.halted)
        assertEquals(17, execution.registers[0])
        assertEquals(2, execution.registers[2])
    }

    @Test
    fun rejectsBadMagicVersionFlagsAndReservedField() {
        val valid = BytecodeBinarySchema.encode(intArrayOf(0x1001, 0xF000))!!
        assertFalse(BytecodeBinarySchema.inspect(valid.copyOf().also { it[0] = 0 }).valid)
        assertFalse(BytecodeBinarySchema.inspect(valid.copyOf().also { it[4] = 2 }).valid)
        assertFalse(BytecodeBinarySchema.inspect(valid.copyOf().also { it[6] = 1 }).valid)
        assertFalse(BytecodeBinarySchema.inspect(valid.copyOf().also { it[12] = 1 }).valid)
    }

    @Test
    fun rejectsTruncatedTrailingAndOversizedPayloads() {
        val valid = BytecodeBinarySchema.encode(intArrayOf(0xF000))!!
        assertFalse(BytecodeBinarySchema.inspect(valid.copyOf(8)).valid)
        assertFalse(BytecodeBinarySchema.inspect(valid + byteArrayOf(0)).valid)
        assertFalse(BytecodeBinarySchema.inspect(ByteArray(BytecodeBinarySchema.MAX_PAYLOAD_BYTES + 1)).valid)
        assertNull(BytecodeBinarySchema.decode(valid.copyOf(8)).instructions)
    }

    @Test
    fun rejectsUnknownOpcodeAndReservedOperandBits() {
        assertNull(BytecodeBinarySchema.encode(intArrayOf(0x7000)))
        assertNull(BytecodeBinarySchema.encode(intArrayOf(0xF001)))
        val valid = BytecodeBinarySchema.encode(intArrayOf(0xF000))!!
        val malformed = valid.copyOf().also {
            it[16] = 0x01
            it[17] = 0x70
        }
        assertFalse(BytecodeBinarySchema.inspect(malformed).valid)
        assertNull(BytecodeBinarySchema.decode(malformed).instructions)
    }

    @Test
    fun rejectsWrongAssetTypeAndCorruptEnvelope() {
        val bytecodePayload = BytecodeBinarySchema.encode(intArrayOf(0xF000))!!
        val wrongType = BinaryAssetContainer.encode(BinaryAssetType.MESH, bytecodePayload)!!
        assertFalse(BytecodeBinarySchema.decodeAsset(wrongType).valid)

        val asset = BytecodeBinarySchema.encodeAsset(intArrayOf(0xF000))!!
        val corrupted = asset.copyOf().also { it[it.lastIndex] = (it.last().toInt() xor 1).toByte() }
        assertFalse(BytecodeBinarySchema.decodeAsset(corrupted).valid)
    }

    @Test
    fun permitsEmptyProgramButEnforcesInstructionLimit() {
        val empty = BytecodeBinarySchema.encode(intArrayOf())!!
        assertTrue(BytecodeBinarySchema.decode(empty).valid)
        assertEquals(0, BytecodeBinarySchema.inspect(empty).instructionCount)
        assertNull(BytecodeBinarySchema.encode(IntArray(BytecodeBinarySchema.MAX_INSTRUCTIONS + 1)))
    }
}
