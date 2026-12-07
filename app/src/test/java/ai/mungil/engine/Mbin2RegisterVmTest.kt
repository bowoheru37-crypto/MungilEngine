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
}
