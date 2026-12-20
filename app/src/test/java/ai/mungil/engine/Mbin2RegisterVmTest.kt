package ai.mungil.engine

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class Mbin2RegisterVmTest {
    private fun asmWord(op: Int, a: Int = 0, b: Int = 0, c: Int = 0): Int =
        ((op and 0xFF) shl 24) or ((a and 0xFF) shl 16) or ((b and 0xFF) shl 8) or (c and 0xFF)

    private fun asmImm(op: Int, a: Int, imm16: Int): Int =
        ((op and 0xFF) shl 24) or ((a and 0xFF) shl 16) or (imm16 and 0xFFFF)

    @Test
    fun encodesDecodesAndExecutesOrbitProgramDeterministically() {
        val prog = intArrayOf(
            asmImm(AsmOpcodes.LOADI, 0, 16),
            asmWord(AsmOpcodes.SINQ, 1, 0),
            asmImm(AsmOpcodes.LOADI, 2, 32),
            asmWord(AsmOpcodes.MULQ, 1, 1, 2),
            asmWord(AsmOpcodes.ROTY, 3, 0),
            asmWord(AsmOpcodes.STOREM, 1, 0, 0),
            asmWord(AsmOpcodes.SPAWN3D, 1, 2, 3),
            asmWord(AsmOpcodes.EMIT, 1),
            asmWord(AsmOpcodes.HALT),
        )
        val encoded = Mbin2RegisterVm.encodeBinaryProgramMBIN2(prog)
        val decoded = Mbin2RegisterVm.decodeBinaryProgramMBIN2(encoded)
        assertTrue(decoded.ok)

        val scratch = RegisterVmScratchState()
        val r1 = Mbin2RegisterVm.runRegisterVmReuse(decoded.instructions, scratch, 512)
        val r2 = Mbin2RegisterVm.runRegisterVm(prog, 512)
        assertTrue(r1.halted)
        assertTrue(r1.verified)
        assertEquals(RegisterVmTrap.OK, r1.trap)
        assertEquals(90, r1.yawDeg)
        assertEquals(listOf(MemorySlotValue(0, 32)), r1.memoryNonZero)
        assertEquals(r1.binaryChecksum, r2.binaryChecksum)
        assertEquals(r1.steps, r2.steps)
    }

    @Test
    fun rejectsCorruptedChecksumAndOutOfBoundsMemoryBeforeExecution() {
        val prog = intArrayOf(
            asmImm(AsmOpcodes.LOADI, 0, 77),
            asmWord(AsmOpcodes.STOREM, 0, 0, 99),
            asmWord(AsmOpcodes.HALT),
        )
        val encoded = Mbin2RegisterVm.encodeBinaryProgramMBIN2(prog)
        encoded[encoded.lastIndex] = (encoded[encoded.lastIndex].toInt() xor 0xFF).toByte()
        assertFalse(Mbin2RegisterVm.decodeBinaryProgramMBIN2(encoded).ok)

        val blocked = Mbin2RegisterVm.runRegisterVm(prog, 64)
        assertFalse(blocked.verified)
        assertEquals(RegisterVmTrap.VERIFIER_BLOCKED, blocked.trap)
    }

    @Test
    fun trimMemoryReportsCapacityDeltaRatherThanAllScrubbedSlots() {
        val pool = Mbin2VmBufferPool(capacity = 4)
        assertEquals(2, pool.trimMemory(VmMemoryPressure.CRITICAL))
        assertEquals(0, pool.trimMemory(VmMemoryPressure.CRITICAL))
        assertEquals(0, pool.trimMemory(VmMemoryPressure.NORMAL))
        assertEquals(4, pool.effectiveCapacity)
        assertEquals(0, pool.trimMemory(VmMemoryPressure.NORMAL))
    }

    @Test
    fun pooledVmEnforcesMemoryPressureTrimmingAndGenerationIsolation() {
        val pool = Mbin2VmBufferPool(capacity = 4)
        assertEquals(2, pool.trimMemory(VmMemoryPressure.CRITICAL))

        val s1 = pool.acquireSlot()
        val g1 = pool.generationOf(s1)
        val s2 = pool.acquireSlot()
        val g2 = pool.generationOf(s2)
        assertTrue(s1 >= 0 && s2 >= 0)
        assertEquals(-1, pool.acquireSlot())

        val counter = intArrayOf(
            asmWord(AsmOpcodes.LOADM, 1, 0, 0),
            asmImm(AsmOpcodes.LOADI, 2, 1),
            asmWord(AsmOpcodes.ADD, 1, 1, 2),
            asmWord(AsmOpcodes.STOREM, 1, 0, 0),
            asmWord(AsmOpcodes.EMIT, 1),
            asmWord(AsmOpcodes.HALT),
        )
        assertEquals(Mbin2VmBufferPool.VM_STATUS_HALTED, pool.executeSlot(counter, s1, g1, preserveMemory = true))
        assertEquals(Mbin2VmBufferPool.VM_STATUS_HALTED, pool.executeSlot(counter, s1, g1, preserveMemory = true))
        assertEquals(2, pool.readMemory(s1, g1, 0))
        assertEquals(2, pool.readEmitted(s1, g1, 0))

        assertTrue(pool.releaseSlot(s1, g1))
        assertFalse(pool.isSlotActive(s1, g1))
        assertEquals(Mbin2VmBufferPool.VM_STATUS_INVALID, pool.executeSlot(counter, s1, g1))

        assertTrue(pool.releaseSlot(s2, g2))
        pool.dispose()
        assertEquals(0L, pool.slabByteLength)
        assertEquals(-1, pool.acquireSlot())
    }

    @Test
    fun verifierRequiresTerminalHaltAndRejectsOversizedProgramsBeforeChecksum() {
        val earlyHalt = intArrayOf(
            asmWord(AsmOpcodes.HALT),
            asmWord(AsmOpcodes.NOP),
            asmWord(AsmOpcodes.HALT),
        )
        val earlyValidation = Mbin2RegisterVm.verifyAssemblyBytecode(earlyHalt)
        assertFalse(earlyValidation.valid)
        assertTrue(earlyValidation.errors.any { it.contains("HALT must be the final instruction") })

        val missingHalt = Mbin2RegisterVm.runRegisterVm(intArrayOf(asmWord(AsmOpcodes.NOP)), 64)
        assertFalse(missingHalt.halted)
        assertFalse(missingHalt.verified)
        assertEquals(RegisterVmTrap.VERIFIER_BLOCKED, missingHalt.trap)

        val oversized = IntArray(Mbin2RegisterVm.MAX_PROGRAM_WORDS + 1)
        oversized[oversized.lastIndex] = asmWord(AsmOpcodes.HALT)
        val oversizedValidation = Mbin2RegisterVm.verifyAssemblyBytecode(oversized)
        assertFalse(oversizedValidation.valid)
        assertTrue(oversizedValidation.errors.any { it.contains("exceeds 512-instruction cap") })

        val oversizedRun = Mbin2RegisterVm.runRegisterVm(oversized, 64)
        assertFalse(oversizedRun.verified)
        assertEquals(RegisterVmTrap.VERIFIER_BLOCKED, oversizedRun.trap)
        assertEquals("", oversizedRun.binaryChecksum)
    }
}
