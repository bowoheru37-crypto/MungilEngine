package com.example.engine

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class BytecodeVmTest {
    @Test
    fun compilesAndExecutesValidProgramDeterministically() {
        val compiled = BytecodeVm.compileBytecode("SET 12\nADD 5\nSPAWN 2\nEND")
        assertTrue(compiled.errors.isEmpty())
        assertTrue(BytecodeVm.verifyBytecode(compiled.instructions).valid)

        val first = BytecodeVm.runBytecodeVm(compiled.instructions)
        val second = BytecodeVm.runBytecodeVm(compiled.instructions)
        assertTrue(first.halted)
        assertEquals(17, first.registers[0])
        assertEquals(2, first.registers[2])
        assertEquals(first.steps, second.steps)
        assertEquals(first.log, second.log)
    }

    @Test
    fun rejectsUnknownAndOutOfRangeInstructionsBeforeExecution() {
        val unknown = BytecodeVm.runBytecodeVm(intArrayOf(0x7000, 0xF000))
        assertTrue(unknown.halted)
        assertEquals(0, unknown.steps)
        assertFalse(BytecodeVm.verifyBytecode(intArrayOf(0x7000)).valid)
        assertFalse(BytecodeVm.verifyBytecode(intArrayOf(-1)).valid)
        assertFalse(BytecodeVm.verifyBytecode(intArrayOf(0x10000)).valid)
        assertFalse(BytecodeVm.verifyBytecode(intArrayOf(0x0FFF)).valid)
        assertFalse(BytecodeVm.verifyBytecode(intArrayOf(0xF001)).valid)
    }

    @Test
    fun boundsProgramAndExecutionSteps() {
        val oversized = IntArray(BytecodeVm.MAX_PROGRAM_WORDS + 1)
        assertFalse(BytecodeVm.verifyBytecode(oversized).valid)
        val program = IntArray(BytecodeVm.MAX_VM_STEPS + 10) { 0 }
        val result = BytecodeVm.runBytecodeVm(program, Int.MAX_VALUE)
        assertEquals(BytecodeVm.MAX_VM_STEPS, result.steps)
    }

    @Test
    fun rejectsMalformedOperandsAndUnexpectedArguments() {
        val malformed = BytecodeVm.compileBytecode(
            "# header\nSET nope\nADD\nSUB 1 extra\nEND 0"
        )
        assertEquals(4, malformed.errors.size)
        assertTrue(malformed.instructions.isEmpty())
        assertTrue(malformed.errors[0].startsWith("Line 2:"))
        assertTrue(malformed.errors[1].startsWith("Line 3:"))
        assertTrue(malformed.errors[2].startsWith("Line 4:"))
        assertTrue(malformed.errors[3].startsWith("Line 5:"))
    }

    @Test
    fun acceptsZeroOperandInstructionsWithoutArguments() {
        val compiled = BytecodeVm.compileBytecode("NOP\nSET 0\nEND")
        assertTrue(compiled.errors.isEmpty())
        assertEquals(3, compiled.instructions.size)
        assertTrue(BytecodeVm.runBytecodeVm(compiled.instructions).halted)
    }

    @Test
    fun rejectsOversizedCompilerInput() {
        val result = BytecodeVm.compileBytecode(" ".repeat(BytecodeVm.MAX_SOURCE_CHARS + 1))
        assertTrue(result.instructions.isEmpty())
        assertFalse(result.errors.isEmpty())
    }

    @Test
    fun roundTripsUtf8RlePayload() {
        val source = "MUNGIL • engine • audio • 2D/3D"
        val packed = BytecodeVm.packRleBytes(source)
        assertEquals(source, BytecodeVm.unpackRleBytes(packed.bytes))
    }

    @Test
    fun rejectsMalformedRlePairsAndZeroRuns() {
        val oddPayload = "MPAK7".encodeToByteArray() + byteArrayOf(1)
        val zeroRun = "MPAK7".encodeToByteArray() + byteArrayOf(0, 65)
        assertEquals("", BytecodeVm.unpackRleBytes(oddPayload))
        assertEquals("", BytecodeVm.unpackRleBytes(zeroRun))
    }

    @Test
    fun rejectsRleExpansionAboveConfiguredLimit() {
        val pairCount = (BytecodeVm.MAX_RLE_UNPACKED_BYTES / 255) + 1
        val packed = ByteArray(5 + pairCount * 2)
        "MPAK7".encodeToByteArray().copyInto(packed)
        for (i in 0 until pairCount) {
            packed[5 + i * 2] = 255.toByte()
            packed[6 + i * 2] = 65
        }
        assertEquals("", BytecodeVm.unpackRleBytes(packed))
    }
    @Test
    fun rejectsOversizedRleInputBeforeAllocatingPackedOutput() {
        val oversized = "a".repeat(BytecodeVm.MAX_RLE_UNPACKED_BYTES + 1)
        val failure = runCatching { BytecodeVm.packRleBytes(oversized) }.exceptionOrNull()
        assertTrue(failure is IllegalArgumentException)
    }

    @Test
    fun emptyRlePayloadHasAValidHeaderAndRoundTrips() {
        val packed = BytecodeVm.packRleBytes("")
        assertEquals("MPAK7", packed.header)
        assertEquals(5, packed.packedBytes)
        assertEquals("", BytecodeVm.unpackRleBytes(packed.bytes))
    }

    @Test
    fun distinguishesNormalCompletionFromFuelExhaustion() {
        val completed = BytecodeVm.runBytecodeVm(intArrayOf(0x1001, 0xF000), maxSteps = 8)
        assertTrue(completed.halted)
        assertEquals(BytecodeVmTermination.HALTED, completed.termination)

        val naturallyCompleted = BytecodeVm.runBytecodeVm(intArrayOf(0x1001), maxSteps = 8)
        assertFalse(naturallyCompleted.halted)
        assertEquals(BytecodeVmTermination.COMPLETED, naturallyCompleted.termination)

        val exhausted = BytecodeVm.runBytecodeVm(intArrayOf(0x0000, 0x0000), maxSteps = 1)
        assertFalse(exhausted.halted)
        assertEquals(1, exhausted.steps)
        assertEquals(BytecodeVmTermination.FUEL_EXHAUSTED, exhausted.termination)

        val invalid = BytecodeVm.runBytecodeVm(intArrayOf(0x7000))
        assertTrue(invalid.halted)
        assertEquals(BytecodeVmTermination.TRAPPED, invalid.termination)
        assertEquals(BytecodeVmTrapCode.INVALID_BYTECODE, invalid.trapCode)
    }

    @Test
    fun rleDecoderValidatesAllRunsBeforeProducingOutput() {
        val valid = "MPAK7".encodeToByteArray() + byteArrayOf(3, 65, 2, 66)
        assertEquals("AAABB", BytecodeVm.unpackRleBytes(valid))

        val invalidLateRun = "MPAK7".encodeToByteArray() + byteArrayOf(3, 65, 0, 66)
        assertEquals("", BytecodeVm.unpackRleBytes(invalidLateRun))
    }

    @Test
    fun rleDecoderHandlesLargeRunCountWithoutChangingDecodedContent() {
        val pairCount = 32_768
        val packed = ByteArray(5 + pairCount * 2)
        "MPAK7".encodeToByteArray().copyInto(packed)
        for (i in 0 until pairCount) {
            packed[5 + i * 2] = 1
            packed[6 + i * 2] = 65
        }
        assertEquals("A".repeat(pairCount), BytecodeVm.unpackRleBytes(packed))
    }

}
