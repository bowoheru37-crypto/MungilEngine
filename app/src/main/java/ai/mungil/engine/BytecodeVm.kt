package ai.mungil.engine

object BytecodeOpcodes {
    const val NOP = 0x0
    const val SET = 0x1
    const val ADD = 0x2
    const val SUB = 0x3
    const val SAY = 0x4
    const val SPAWN = 0x5
    const val END = 0xF
}

data class CompiledBytecode(
    val instructions: IntArray,
    val errors: List<String>
)

data class BytecodeVmResult(
    val halted: Boolean,
    val steps: Int,
    val registers: IntArray,
    val log: List<String>
)

data class BytecodeValidation(val valid: Boolean, val errors: List<String>)

data class SeedWorldTile(val x: Int, val y: Int, val kind: String)
data class SeedWorldResult(val seed: Int, val biome: String, val difficulty: Int, val tiles: List<SeedWorldTile>)

data class RlePackResult(
    val header: String,
    val originalBytes: Int,
    val packedBytes: Int,
    val ratioPct: Int,
    val bytes: ByteArray
)

object BytecodeVm {
    const val MAX_SOURCE_CHARS = 65_536
    const val MAX_PROGRAM_WORDS = 8_192
    const val MAX_VM_STEPS = 4_096
    const val MAX_RLE_UNPACKED_BYTES = 16 * 1024 * 1024
    const val MAX_RLE_PACKED_BYTES = 5 + (MAX_RLE_UNPACKED_BYTES * 2)

    private val VALID_OPCODES = setOf(
        BytecodeOpcodes.NOP, BytecodeOpcodes.SET, BytecodeOpcodes.ADD,
        BytecodeOpcodes.SUB, BytecodeOpcodes.SAY, BytecodeOpcodes.SPAWN,
        BytecodeOpcodes.END
    )
    private const val MAX_LOG_ENTRIES = 256
    private val WHITESPACE_REGEX = Regex("\\s+")

    fun compileBytecode(source: String): CompiledBytecode {
        if (source.length > MAX_SOURCE_CHARS) {
            return CompiledBytecode(intArrayOf(), listOf("Source exceeds the configured size limit."))
        }
        val lines = source.lines().mapIndexedNotNull { index, raw ->
            val line = raw.trim()
            if (line.isEmpty() || line.startsWith("#") || line.startsWith("//")) null
            else (index + 1) to line
        }
        if (lines.size > MAX_PROGRAM_WORDS) {
            return CompiledBytecode(intArrayOf(), listOf("Program exceeds the instruction limit."))
        }
        val words = ArrayList<Int>(lines.size)
        val errors = ArrayList<String>()

        for ((lineNumber, line) in lines) {
            val parts = line.split(WHITESPACE_REGEX)
            val opName = parts[0].uppercase()
            val opCode = when (opName) {
                "NOP" -> BytecodeOpcodes.NOP
                "SET" -> BytecodeOpcodes.SET
                "ADD" -> BytecodeOpcodes.ADD
                "SUB" -> BytecodeOpcodes.SUB
                "SAY" -> BytecodeOpcodes.SAY
                "SPAWN" -> BytecodeOpcodes.SPAWN
                "END", "HALT" -> BytecodeOpcodes.END
                else -> {
                    errors.add("Line $lineNumber: unknown opcode $opName")
                    continue
                }
            }

            val requiresOperand = when (opCode) {
                BytecodeOpcodes.SET, BytecodeOpcodes.ADD, BytecodeOpcodes.SUB,
                BytecodeOpcodes.SAY, BytecodeOpcodes.SPAWN -> true
                else -> false
            }
            if (requiresOperand && parts.size != 2) {
                errors.add("Line $lineNumber: $opName requires exactly one integer operand.")
                continue
            }
            if (!requiresOperand && parts.size != 1) {
                errors.add("Line $lineNumber: $opName does not accept an operand.")
                continue
            }

            val arg = if (requiresOperand) parts[1].toIntOrNull() else 0
            if (arg == null) {
                errors.add("Line $lineNumber: operand must be an integer.")
                continue
            }
            if (arg !in 0..0x0FFF) {
                errors.add("Line $lineNumber: operand $arg out of 12-bit range (0..4095)")
                continue
            }
            words.add(((opCode and 0xF) shl 12) or (arg and 0x0FFF))
        }
        return CompiledBytecode(if (errors.isEmpty()) words.toIntArray() else intArrayOf(), errors)
    }

    fun verifyBytecode(instructions: IntArray): BytecodeValidation {
        if (instructions.size > MAX_PROGRAM_WORDS) {
            return BytecodeValidation(false, listOf("Program exceeds the instruction limit."))
        }
        val errors = ArrayList<String>()
        for (index in instructions.indices) {
            val word = instructions[index]
            if (word !in 0..0xFFFF) {
                errors.add("Instruction $index is outside the 16-bit word range.")
                continue
            }
            val opcode = (word ushr 12) and 0xF
            if (opcode !in VALID_OPCODES) {
                errors.add("Instruction $index uses unknown opcode $opcode.")
            } else if ((opcode == BytecodeOpcodes.NOP || opcode == BytecodeOpcodes.END) && (word and 0x0FFF) != 0) {
                errors.add("Instruction $index has non-zero reserved operand bits.")
            }
        }
        return BytecodeValidation(errors.isEmpty(), errors)
    }

    fun runBytecodeVm(instructions: IntArray, maxSteps: Int = 256): BytecodeVmResult {
        val regs = IntArray(16)
        val log = ArrayList<String>()
        val validation = verifyBytecode(instructions)
        if (!validation.valid) {
            return BytecodeVmResult(true, 0, regs, validation.errors.take(MAX_LOG_ENTRIES))
        }
        val stepLimit = maxSteps.coerceIn(0, MAX_VM_STEPS)
        var pc = 0
        var steps = 0
        var halted = false

        while (pc < instructions.size && steps < stepLimit) {
            val word = instructions[pc++]
            val op = (word ushr 12) and 0xF
            val arg = word and 0x0FFF
            steps++
            when (op) {
                BytecodeOpcodes.NOP -> {}
                BytecodeOpcodes.SET -> regs[0] = arg
                BytecodeOpcodes.ADD -> regs[0] += arg
                BytecodeOpcodes.SUB -> regs[0] -= arg
                BytecodeOpcodes.SAY -> {
                    regs[1] = arg
                    if (log.size < MAX_LOG_ENTRIES) log.add("SAY #$arg (R0=${regs[0]})")
                }
                BytecodeOpcodes.SPAWN -> {
                    regs[2] += arg
                    if (log.size < MAX_LOG_ENTRIES) log.add("SPAWN entity x$arg (total R2=${regs[2]})")
                }
                BytecodeOpcodes.END -> {
                    halted = true
                    break
                }
            }
        }
        return BytecodeVmResult(halted, steps, regs, log)
    }

    /** Shared Mungil xorshift32 step; arithmetic wraps modulo 2^32. */
    fun mungilRngNext(seed: Int): Int {
        var state = seed
        if (state == 0) state = 0x6D2B79F5
        state = state xor (state shl 13)
        state = state xor (state ushr 17)
        state = state xor (state shl 5)
        return state
    }

    fun createSeedRng(seed: Int): () -> Float {
        var state = seed
        return {
            state = mungilRngNext(state)
            ((state.toLong() and 0xFFFFFFFFL).toDouble() / 4294967296.0).toFloat()
        }
    }

    fun generateSeedWorld(seed: Int): SeedWorldResult {
        val rng = createSeedRng(seed)
        val biomes = listOf("Desa Fajar", "Jembatan Badai", "Menara Kala")
        val biome = biomes[(rng() * biomes.size).toInt().coerceIn(0, 2)]
        val difficulty = 1 + (rng() * 5).toInt()
        val tiles = (0 until 12).map { i ->
            val kind = when {
                i == 0 -> "spawn"
                i == 11 -> "gate"
                rng() < 0.28f -> "shard"
                rng() < 0.55f -> "enemy"
                else -> "platform"
            }
            SeedWorldTile(i * 64, 180 + (rng() * 90).toInt(), kind)
        }
        return SeedWorldResult(seed, biome, difficulty, tiles)
    }

    fun computeChecksum(text: String): String {
        var hash = 0x811c9dc5u
        val bytes = text.encodeToByteArray()
        for (b in bytes) {
            hash = hash xor (b.toUInt() and 0xFFu)
            hash *= 0x01000193u
        }
        return hash.toString(16).padStart(8, '0')
    }

    private fun utf8LengthWithinLimit(value: String, limit: Int): Boolean {
        var bytes = 0
        var index = 0
        while (index < value.length) {
            val codePoint = Character.codePointAt(value, index)
            val additional = when {
                codePoint <= 0x7F -> 1
                codePoint <= 0x7FF -> 2
                codePoint in 0xD800..0xDFFF -> 3
                codePoint <= 0xFFFF -> 3
                else -> 4
            }
            if (bytes > limit - additional) return false
            bytes += additional
            index += Character.charCount(codePoint)
        }
        return true
    }

    fun packRleBytes(input: String): RlePackResult {
        require(utf8LengthWithinLimit(input, MAX_RLE_UNPACKED_BYTES)) {
            "Input exceeds the configured RLE size limit."
        }
        val raw = input.encodeToByteArray()
        require(raw.size <= MAX_RLE_UNPACKED_BYTES) {
            "Encoded input exceeds the configured RLE size limit."
        }
        val out = java.io.ByteArrayOutputStream(minOf(raw.size + 5, 64 * 1024))
        out.write("MPAK7".encodeToByteArray())
        var i = 0
        while (i < raw.size) {
            val b = raw[i]
            var run = 1
            while (i + run < raw.size && raw[i + run] == b && run < 255) {
                run++
            }
            out.write(run)
            out.write(b.toInt() and 0xFF)
            i += run
        }
        val packed = out.toByteArray()
        val ratio = if (raw.isEmpty()) 100 else ((packed.size * 100f) / raw.size).toInt()
        return RlePackResult("MPAK7", raw.size, packed.size, ratio, packed)
    }

    fun unpackRleBytes(packed: ByteArray): String {
        if (
            packed.size < 5 ||
            packed.size > MAX_RLE_PACKED_BYTES ||
            (packed.size - 5) % 2 != 0
        ) return ""
        if (
            packed[0] != 'M'.code.toByte() ||
            packed[1] != 'P'.code.toByte() ||
            packed[2] != 'A'.code.toByte() ||
            packed[3] != 'K'.code.toByte() ||
            packed[4] != '7'.code.toByte()
        ) return ""

        // Pass 1: validate runs & exact output byte length before any heap allocation (API 21 Eco OOM guard).
        var totalBytes = 0L
        var i = 5
        while (i < packed.size) {
            val count = packed[i].toInt() and 0xFF
            if (count == 0) return ""
            totalBytes += count.toLong()
            if (totalBytes > MAX_RLE_UNPACKED_BYTES) return ""
            i += 2
        }

        val outBytes = try {
            ByteArray(totalBytes.toInt())
        } catch (_: OutOfMemoryError) {
            return ""
        }
        var writePos = 0
        i = 5
        while (i < packed.size) {
            val count = packed[i].toInt() and 0xFF
            val value = packed[i + 1]
            outBytes.fill(value, writePos, writePos + count)
            writePos += count
            i += 2
        }
        return try {
            Charsets.UTF_8.newDecoder()
                .onMalformedInput(java.nio.charset.CodingErrorAction.REPORT)
                .onUnmappableCharacter(java.nio.charset.CodingErrorAction.REPORT)
                .decode(java.nio.ByteBuffer.wrap(outBytes))
                .toString()
        } catch (_: java.nio.charset.CharacterCodingException) {
            ""
        }
    }
}

object MungilEngineApi {
    fun runCommandSummary(command: String): String {
        val trimmed = command.trim()
        return when {
            trimmed.startsWith("E.create") -> "Spawned entity via $trimmed"
            trimmed.startsWith("E.move") -> "Displaced actor via $trimmed"
            trimmed.startsWith("E.on") -> "Bound No-Code event rule via $trimmed"
            trimmed.startsWith("E.playSound") -> "Triggered AudioPool16 SFX via $trimmed"
            trimmed.startsWith("E.setMode") -> "Switched render pipeline via $trimmed"
            trimmed.startsWith("E.setPhysics") -> "Applied physics profile via $trimmed"
            trimmed.startsWith("E.cameraShake") -> "Queued camera impulse via $trimmed"
            else -> "Executed MungilE command: $trimmed"
        }
    }
}

object AsmOpcodes {
    const val NOP = 0x00
    const val LOADI = 0x01
    const val MOV = 0x02
    const val ADD = 0x03
    const val SUB = 0x04
    const val MULQ = 0x05
    const val SINQ = 0x06
    const val LOADM = 0x07
    const val STOREM = 0x08
    const val JMP = 0x09
    const val JNZ = 0x0A
    const val JZ = 0x0B
    const val SPAWN3D = 0x0C
    const val ROTY = 0x0D
    const val EMIT = 0x0E
    const val HALT = 0x0F
}

enum class RegisterVmTrap {
    OK,
    GAS_LIMIT,
    TRAP_MEM_OOB,
    TRAP_BAD_JUMP,
    TRAP_ILLEGAL_OP,
    VERIFIER_BLOCKED,
}

data class Spawned3dPoint(val x: Int, val y: Int, val z: Int)
data class MemorySlotValue(val slot: Int, val value: Int)

data class Mbin2DecodeResult(
    val ok: Boolean,
    val instructions: IntArray,
    val reason: String,
)

data class RegisterVmResult(
    val halted: Boolean,
    val verified: Boolean,
    val trap: RegisterVmTrap,
    val steps: Int,
    val gasRemaining: Int,
    val registers: IntArray,
    val memoryNonZero: List<MemorySlotValue>,
    val spawned3d: List<Spawned3dPoint>,
    val yawDeg: Int,
    val log: List<String>,
    val binaryChecksum: String,
)

class RegisterVmScratchState {
    val regs = IntArray(Mbin2RegisterVm.REGISTER_COUNT)
    val mem = IntArray(Mbin2RegisterVm.SANDBOX_MEM_WORDS)
    val log = ArrayList<String>(32)
    val spawned3d = ArrayList<Spawned3dPoint>(16)
}

/**
 * Deterministic 32-bit Register VM & MBIN2 binary decoder/verifier matching `src/engine/bytecode.ts`.
 * Pre-allocatable `RegisterVmScratchState` eliminates per-frame GC allocations on low-entry Android hardware.
 */
object Mbin2RegisterVm {
    const val REGISTER_COUNT = 16
    const val SANDBOX_MEM_WORDS = 64
    const val MAX_PROGRAM_WORDS = 512
    const val MAX_STEPS = 4_096
    private const val MAX_SPAWNED = 32
    private const val MAX_LOG_ENTRIES = 256

    private val SIN_Q8_LUT = intArrayOf(
        0, 25, 50, 74, 98, 121, 142, 162,
        181, 198, 213, 226, 237, 245, 251, 255,
        256, 255, 251, 245, 237, 226, 213, 198,
        181, 162, 142, 121, 98, 74, 50, 25,
        0, -25, -50, -74, -98, -121, -142, -162,
        -181, -198, -213, -226, -237, -245, -251, -255,
        -256, -255, -251, -245, -237, -226, -213, -198,
        -181, -162, -142, -121, -98, -74, -50, -25,
    )

    private fun fnv1aBytesUint32(bytes: ByteArray, length: Int): UInt {
        var hash = 0x811c9dc5u
        val cap = length.coerceIn(0, bytes.size)
        for (i in 0 until cap) {
            hash = hash xor (bytes[i].toUInt() and 0xFFu)
            hash *= 0x01000193u
        }
        return hash
    }

    fun computeWordsChecksumHex(instructions: IntArray): String {
        var hash = 0x811c9dc5u
        for (w in instructions) {
            hash = hash xor (w.toUInt() and 0xFFu)
            hash *= 0x01000193u
            hash = hash xor ((w.toUInt() shr 8) and 0xFFu)
            hash *= 0x01000193u
            hash = hash xor ((w.toUInt() shr 16) and 0xFFu)
            hash *= 0x01000193u
            hash = hash xor ((w.toUInt() shr 24) and 0xFFu)
            hash *= 0x01000193u
        }
        return hash.toString(16).padStart(8, '0')
    }

    fun encodeBinaryProgramMBIN2(instructions: IntArray): ByteArray {
        require(instructions.size <= MAX_PROGRAM_WORDS) {
            "MBIN2 program exceeds $MAX_PROGRAM_WORDS-instruction limit."
        }
        val count = instructions.size
        val headerLen = 7
        val payloadLen = count * 4
        val buf = ByteArray(headerLen + payloadLen + 4)
        buf[0] = 0x4D // M
        buf[1] = 0x42 // B
        buf[2] = 0x49 // I
        buf[3] = 0x4E // N
        buf[4] = 0x32 // 2
        buf[5] = ((count ushr 8) and 0xFF).toByte()
        buf[6] = (count and 0xFF).toByte()
        for (i in 0 until count) {
            val w = instructions[i]
            val off = headerLen + i * 4
            buf[off] = (w and 0xFF).toByte()
            buf[off + 1] = ((w ushr 8) and 0xFF).toByte()
            buf[off + 2] = ((w ushr 16) and 0xFF).toByte()
            buf[off + 3] = ((w ushr 24) and 0xFF).toByte()
        }
        val hash = fnv1aBytesUint32(buf, headerLen + payloadLen).toInt()
        val hashOff = headerLen + payloadLen
        buf[hashOff] = (hash and 0xFF).toByte()
        buf[hashOff + 1] = ((hash ushr 8) and 0xFF).toByte()
        buf[hashOff + 2] = ((hash ushr 16) and 0xFF).toByte()
        buf[hashOff + 3] = ((hash ushr 24) and 0xFF).toByte()
        return buf
    }

    fun decodeBinaryProgramMBIN2(bytes: ByteArray): Mbin2DecodeResult {
        if (bytes.size < 11) {
            return Mbin2DecodeResult(false, intArrayOf(), "Binary too short")
        }
        if (
            bytes[0] != 0x4D.toByte() ||
            bytes[1] != 0x42.toByte() ||
            bytes[2] != 0x49.toByte() ||
            bytes[3] != 0x4E.toByte() ||
            bytes[4] != 0x32.toByte()
        ) {
            return Mbin2DecodeResult(false, intArrayOf(), "Invalid MBIN2 magic header")
        }
        val count = ((bytes[5].toInt() and 0xFF) shl 8) or (bytes[6].toInt() and 0xFF)
        if (count > MAX_PROGRAM_WORDS || bytes.size != 7 + count * 4 + 4) {
            return Mbin2DecodeResult(false, intArrayOf(), "Corrupted length header")
        }
        val actualHash = fnv1aBytesUint32(bytes, 7 + count * 4)
        val hashOff = 7 + count * 4
        val expectedHash = (
            (bytes[hashOff].toUInt() and 0xFFu) or
                ((bytes[hashOff + 1].toUInt() and 0xFFu) shl 8) or
                ((bytes[hashOff + 2].toUInt() and 0xFFu) shl 16) or
                ((bytes[hashOff + 3].toUInt() and 0xFFu) shl 24)
            )
        if (actualHash != expectedHash) {
            return Mbin2DecodeResult(false, intArrayOf(), "FNV-1a checksum mismatch")
        }
        val out = IntArray(count)
        for (i in 0 until count) {
            val off = 7 + i * 4
            out[i] = (
                (bytes[off].toInt() and 0xFF) or
                    ((bytes[off + 1].toInt() and 0xFF) shl 8) or
                    ((bytes[off + 2].toInt() and 0xFF) shl 16) or
                    ((bytes[off + 3].toInt() and 0xFF) shl 24)
                )
        }
        return Mbin2DecodeResult(true, out, "Verified MBIN2")
    }

    private fun verifyTerminalEnvelope(instructions: IntArray): BytecodeValidation {
        val errors = ArrayList<String>()
        if (instructions.isEmpty()) errors.add("Empty instruction stream")
        if (instructions.size > MAX_PROGRAM_WORDS) {
            errors.add("Program exceeds $MAX_PROGRAM_WORDS-instruction cap")
            return BytecodeValidation(false, errors)
        }
        val hasTerminalHalt = instructions.isNotEmpty() &&
            ((instructions.last() ushr 24) and 0xFF) == AsmOpcodes.HALT
        for (pc in 0 until maxOf(0, instructions.size - 1)) {
            val op = (instructions[pc] ushr 24) and 0xFF
            if (op == AsmOpcodes.HALT) errors.add("PC $pc: HALT must be the final instruction")
        }
        if (!hasTerminalHalt) errors.add("Missing terminal HALT instruction")
        return BytecodeValidation(errors.isEmpty(), errors)
    }

    fun verifyAssemblyBytecode(instructions: IntArray): BytecodeValidation {
        val errors = ArrayList<String>()
        if (instructions.isEmpty()) errors.add("Empty instruction stream")
        if (instructions.size > MAX_PROGRAM_WORDS) {
            errors.add("Program exceeds $MAX_PROGRAM_WORDS-instruction cap")
            return BytecodeValidation(false, errors)
        }

        val hasTerminalHalt = instructions.isNotEmpty() &&
            ((instructions.last() ushr 24) and 0xFF) == AsmOpcodes.HALT
        for (pc in instructions.indices) {
            val word = instructions[pc]
            val op = (word ushr 24) and 0xFF
            val a = (word ushr 16) and 0xFF
            val b = (word ushr 8) and 0xFF
            val c = word and 0xFF
            val imm16 = word and 0xFFFF

            if (op !in AsmOpcodes.NOP..AsmOpcodes.HALT) {
                errors.add("PC $pc: illegal opcode 0x${op.toString(16)}")
                continue
            }
            if (op == AsmOpcodes.HALT && pc != instructions.lastIndex) {
                errors.add("PC $pc: HALT must be the final instruction")
            }

            when (op) {
                AsmOpcodes.NOP, AsmOpcodes.HALT -> {
                    if (a != 0 || b != 0 || c != 0) {
                        errors.add("PC $pc: reserved operand bits must be zero")
                    }
                }
                AsmOpcodes.LOADI -> {
                    if (a >= REGISTER_COUNT) errors.add("PC $pc: register R$a out of range")
                }
                AsmOpcodes.MOV, AsmOpcodes.SINQ, AsmOpcodes.ROTY -> {
                    if (a >= REGISTER_COUNT || b >= REGISTER_COUNT) {
                        errors.add("PC $pc: register operand out of range")
                    }
                    if (c != 0) errors.add("PC $pc: reserved operand bits must be zero")
                }
                AsmOpcodes.ADD, AsmOpcodes.SUB, AsmOpcodes.MULQ, AsmOpcodes.SPAWN3D -> {
                    if (a >= REGISTER_COUNT || b >= REGISTER_COUNT || c >= REGISTER_COUNT) {
                        errors.add("PC $pc: register operand out of range")
                    }
                }
                AsmOpcodes.LOADM, AsmOpcodes.STOREM -> {
                    if (a >= REGISTER_COUNT) errors.add("PC $pc: register R$a out of range")
                    if (b != 0) errors.add("PC $pc: reserved operand bits must be zero")
                    if (c >= SANDBOX_MEM_WORDS) errors.add("PC $pc: RAM slot M$c out of sandbox bounds (0..63)")
                }
                AsmOpcodes.JMP -> {
                    if (a != 0) errors.add("PC $pc: JMP reserved operand bits must be zero")
                    if (imm16 >= instructions.size) errors.add("PC $pc: branch target $imm16 out of bounds")
                }
                AsmOpcodes.JNZ, AsmOpcodes.JZ -> {
                    if (a >= REGISTER_COUNT) errors.add("PC $pc: register R$a out of range")
                    if (imm16 >= instructions.size) errors.add("PC $pc: branch target $imm16 out of bounds")
                }
                AsmOpcodes.EMIT -> {
                    if (a >= REGISTER_COUNT) errors.add("PC $pc: register R$a out of range")
                    if (b != 0 || c != 0) errors.add("PC $pc: EMIT reserved operand bits must be zero")
                }
            }
        }
        if (!hasTerminalHalt) errors.add("Missing terminal HALT instruction")
        return BytecodeValidation(errors.isEmpty(), errors)
    }

    fun runRegisterVmReuse(
        instructions: IntArray,
        scratch: RegisterVmScratchState,
        maxSteps: Int = 512,
        skipVerify: Boolean = false,
    ): RegisterVmResult {
        val safeMaxSteps = maxSteps.coerceIn(1, MAX_STEPS)
        val regs = scratch.regs
        val mem = scratch.mem
        regs.fill(0)
        mem.fill(0)
        scratch.log.clear()
        scratch.spawned3d.clear()

        val verification = if (skipVerify) verifyTerminalEnvelope(instructions) else verifyAssemblyBytecode(instructions)
        // Oversized untrusted programs are rejected before a checksum traversal.
        val checksum = if (instructions.size <= MAX_PROGRAM_WORDS) computeWordsChecksumHex(instructions) else ""

        if (!verification.valid) {
            return RegisterVmResult(
                halted = false,
                verified = false,
                trap = RegisterVmTrap.VERIFIER_BLOCKED,
                steps = 0,
                gasRemaining = safeMaxSteps,
                registers = regs.copyOf(),
                memoryNonZero = emptyList(),
                spawned3d = emptyList(),
                yawDeg = 0,
                log = verification.errors.take(MAX_LOG_ENTRIES).map { "[VERIFIER BLOCKED] $it" },
                binaryChecksum = checksum,
            )
        }

        var pc = 0
        var steps = 0
        var halted = false
        var trap = RegisterVmTrap.OK
        var yawDeg = 0

        while (pc < instructions.size && steps < safeMaxSteps) {
            val word = instructions[pc++]
            val op = (word ushr 24) and 0xFF
            val a = (word ushr 16) and 0x0F
            val b = (word ushr 8) and 0x0F
            val cRaw = word and 0xFF
            val c = cRaw and 0x0F
            val imm16 = (word and 0xFFFF).toShort().toInt()
            val target = word and 0xFFFF
            steps++

            when (op) {
                AsmOpcodes.NOP -> {}
                AsmOpcodes.LOADI -> regs[a] = imm16
                AsmOpcodes.MOV -> regs[a] = regs[b]
                AsmOpcodes.ADD -> regs[a] = regs[b] + regs[c]
                AsmOpcodes.SUB -> regs[a] = regs[b] - regs[c]
                AsmOpcodes.MULQ -> regs[a] = (regs[b] * regs[c]) shr 8
                AsmOpcodes.SINQ -> {
                    val idx = ((regs[b] % 64) + 64) % 64
                    regs[a] = SIN_Q8_LUT[idx]
                }
                AsmOpcodes.LOADM -> {
                    if (cRaw >= SANDBOX_MEM_WORDS) {
                        trap = RegisterVmTrap.TRAP_MEM_OOB
                        pc = instructions.size
                    } else {
                        regs[a] = mem[cRaw]
                    }
                }
                AsmOpcodes.STOREM -> {
                    if (cRaw >= SANDBOX_MEM_WORDS) {
                        trap = RegisterVmTrap.TRAP_MEM_OOB
                        pc = instructions.size
                    } else {
                        mem[cRaw] = regs[a]
                    }
                }
                AsmOpcodes.JMP -> {
                    if (target >= instructions.size) {
                        trap = RegisterVmTrap.TRAP_BAD_JUMP
                        pc = instructions.size
                    } else {
                        pc = target
                    }
                }
                AsmOpcodes.JNZ -> {
                    if (regs[a] != 0) {
                        if (target >= instructions.size) {
                            trap = RegisterVmTrap.TRAP_BAD_JUMP
                            pc = instructions.size
                        } else {
                            pc = target
                        }
                    }
                }
                AsmOpcodes.JZ -> {
                    if (regs[a] == 0) {
                        if (target >= instructions.size) {
                            trap = RegisterVmTrap.TRAP_BAD_JUMP
                            pc = instructions.size
                        } else {
                            pc = target
                        }
                    }
                }
                AsmOpcodes.SPAWN3D -> {
                    if (scratch.spawned3d.size < MAX_SPAWNED) {
                        scratch.spawned3d.add(Spawned3dPoint(regs[a], regs[b], regs[c]))
                    }
                    if (scratch.log.size < MAX_LOG_ENTRIES) {
                        scratch.log.add("SPAWN3D (${regs[a]}, ${regs[b]}, ${regs[c]})")
                    }
                }
                AsmOpcodes.ROTY -> {
                    yawDeg = ((regs[b] * 360) shr 6) % 360
                    regs[a] = yawDeg
                    if (scratch.log.size < MAX_LOG_ENTRIES) {
                        scratch.log.add("ROTY yaw=${yawDeg}°")
                    }
                }
                AsmOpcodes.EMIT -> {
                    if (scratch.log.size < MAX_LOG_ENTRIES) {
                        scratch.log.add("EMIT R$a=${regs[a]}")
                    }
                }
                AsmOpcodes.HALT -> {
                    halted = true
                    pc = instructions.size
                }
                else -> {
                    trap = RegisterVmTrap.TRAP_ILLEGAL_OP
                    pc = instructions.size
                }
            }
        }

        if (!halted && trap == RegisterVmTrap.OK && steps >= safeMaxSteps) {
            trap = RegisterVmTrap.GAS_LIMIT
            if (scratch.log.size < MAX_LOG_ENTRIES) {
                scratch.log.add("[GAS GUARD] Halted cleanly at $safeMaxSteps step budget")
            }
        }

        val memoryNonZero = ArrayList<MemorySlotValue>()
        for (slot in 0 until SANDBOX_MEM_WORDS) {
            val v = mem[slot]
            if (v != 0) memoryNonZero.add(MemorySlotValue(slot, v))
        }

        return RegisterVmResult(
            halted = halted,
            verified = verification.valid,
            trap = trap,
            steps = steps,
            gasRemaining = maxOf(0, safeMaxSteps - steps),
            registers = regs.copyOf(),
            memoryNonZero = memoryNonZero,
            spawned3d = scratch.spawned3d.toList(),
            yawDeg = yawDeg,
            log = scratch.log.toList(),
            binaryChecksum = checksum,
        )
    }

    fun runRegisterVm(instructions: IntArray, maxSteps: Int = 512): RegisterVmResult =
        runRegisterVmReuse(instructions, RegisterVmScratchState(), maxSteps)

    internal fun sinQ8Lut(index: Int): Int = SIN_Q8_LUT[((index % 64) + 64) % 64]
}

enum class VmMemoryPressure {
    NORMAL,
    MODERATE,
    CRITICAL,
}

/**
 * Contiguous zero-GC IntArray slab pool for Android API 21+ ECS VM execution.
 * Matches TypeScript `RegisterVmBufferPool` so Eco devices (e.g. Itel A70) allocate
 * fixed primitive backing arrays once at scene startup and support `trimMemory()`.
 */
class Mbin2VmBufferPool(val capacity: Int = DEFAULT_POOL_SLOTS) {
    init {
        require(capacity in 1..MAX_POOL_SLOTS) {
            "VM pool capacity must be between 1 and $MAX_POOL_SLOTS"
        }
    }

    private val intSlab = IntArray(capacity * INT_STRIDE)
    private val spawnXSlab = IntArray(capacity * MAX_SPAWNED)
    private val spawnYSlab = IntArray(capacity * MAX_SPAWNED)
    private val spawnZSlab = IntArray(capacity * MAX_SPAWNED)
    private val generations = IntArray(capacity)
    private val freeSlots = IntArray(capacity) { capacity - 1 - it }
    private val activeFlags = ByteArray(capacity)
    private val slotSteps = IntArray(capacity)
    private val slotSpawnCount = IntArray(capacity)
    private val slotEmitCount = IntArray(capacity)
    private val slotYawDeg = IntArray(capacity)
    private val slotStatus = IntArray(capacity) { VM_STATUS_HALTED }

    private var freeTop = capacity
    private var _effectiveCapacity = capacity
    private var _memoryPressure = VmMemoryPressure.NORMAL
    var activeCount: Int = 0
        private set
    var peakActive: Int = 0
        private set
    var exhaustedCount: Int = 0
        private set
    var disposed: Boolean = false
        private set

    val effectiveCapacity: Int
        get() = if (disposed) 0 else _effectiveCapacity

    val memoryPressure: VmMemoryPressure
        get() = _memoryPressure

    val availableCount: Int
        get() = if (disposed) 0 else maxOf(0, minOf(freeTop, _effectiveCapacity - activeCount))

    val slabByteLength: Long
        get() = if (disposed) 0L else {
            (intSlab.size.toLong() + spawnXSlab.size + spawnYSlab.size + spawnZSlab.size) * 4L
        }

    fun setMemoryPressure(pressure: VmMemoryPressure): Int {
        if (disposed) return 0
        _memoryPressure = pressure
        _effectiveCapacity = when (pressure) {
            VmMemoryPressure.NORMAL -> capacity
            VmMemoryPressure.MODERATE -> maxOf(1, (capacity * 3 + 3) / 4)
            VmMemoryPressure.CRITICAL -> maxOf(1, (capacity + 1) / 2)
        }.coerceAtMost(capacity)
        return _effectiveCapacity
    }

    /**
     * Applies the requested capacity tier and scrubs every inactive slot.
     * Returns the number of effective slots removed from the previous tier;
     * this is not the number of slots scrubbed (all inactive slots are scrubbed).
     */
    fun trimMemory(pressure: VmMemoryPressure = VmMemoryPressure.MODERATE): Int {
        if (disposed) return 0
        val previousCapacity = _effectiveCapacity
        setMemoryPressure(pressure)
        for (slot in 0 until capacity) {
            if (activeFlags[slot].toInt() == 0) {
                zeroSlot(slot)
            }
        }
        return maxOf(0, previousCapacity - _effectiveCapacity)
    }

    fun acquireSlot(): Int {
        if (disposed || freeTop == 0 || activeCount >= _effectiveCapacity) {
            if (!disposed) exhaustedCount++
            return -1
        }
        val slot = freeSlots[--freeTop]
        activeFlags[slot] = 1
        val nextGen = generations[slot] + 1
        generations[slot] = if (nextGen <= 0) 1 else nextGen
        activeCount++
        if (activeCount > peakActive) peakActive = activeCount
        zeroSlot(slot)
        return slot
    }

    fun generationOf(slot: Int): Int =
        if (!disposed && slot in 0 until capacity && activeFlags[slot].toInt() == 1) generations[slot] else 0

    fun isSlotActive(slot: Int, generation: Int): Boolean =
        !disposed && slot in 0 until capacity && generation > 0 &&
            activeFlags[slot].toInt() == 1 && generations[slot] == generation

    fun releaseSlot(slot: Int, generation: Int): Boolean {
        if (!isSlotActive(slot, generation)) return false
        activeFlags[slot] = 0
        zeroSlot(slot)
        activeCount = maxOf(0, activeCount - 1)
        freeSlots[freeTop++] = slot
        return true
    }

    fun clearSlotState(slot: Int, generation: Int): Boolean {
        if (!isSlotActive(slot, generation)) return false
        zeroSlot(slot)
        return true
    }

    fun executeSlot(
        verifiedInstructions: IntArray,
        slot: Int,
        generation: Int,
        maxSteps: Int = 512,
        preserveMemory: Boolean = false,
        seedR0: Int = 0,
        seedR1: Int = 0,
        seedR2: Int = 0,
        seedR3: Int = 0,
        seedR4: Int = 0,
    ): Int {
        if (!isSlotActive(slot, generation)) return VM_STATUS_INVALID
        val count = verifiedInstructions.size
        if (count == 0 || count > Mbin2RegisterVm.MAX_PROGRAM_WORDS) {
            slotStatus[slot] = VM_STATUS_INVALID
            return VM_STATUS_INVALID
        }
        val budget = maxSteps.coerceIn(1, Mbin2RegisterVm.MAX_STEPS)
        val regBase = slot * INT_STRIDE
        val memBase = regBase + MEM_OFFSET
        val emitBase = regBase + EMIT_OFFSET

        intSlab.fill(0, regBase, regBase + Mbin2RegisterVm.REGISTER_COUNT)
        if (!preserveMemory) {
            intSlab.fill(0, memBase, memBase + Mbin2RegisterVm.SANDBOX_MEM_WORDS)
        }
        intSlab.fill(0, emitBase, emitBase + MAX_EMITTED)
        intSlab[regBase] = seedR0
        intSlab[regBase + 1] = seedR1
        intSlab[regBase + 2] = seedR2
        intSlab[regBase + 3] = seedR3
        intSlab[regBase + 4] = seedR4

        val spawnBase = slot * MAX_SPAWNED
        var pc = 0
        var steps = 0
        var halted = false
        var trap = false
        var spawnCount = 0
        var emitCount = 0
        var yawDeg = 0

        while (pc < count && steps < budget) {
            val word = verifiedInstructions[pc++]
            val op = (word ushr 24) and 0xFF
            val a = (word ushr 16) and 0x0F
            val b = (word ushr 8) and 0x0F
            val cRaw = word and 0xFF
            val c = cRaw and 0x0F
            val imm16 = (word and 0xFFFF).toShort().toInt()
            val target = word and 0xFFFF
            steps++

            when (op) {
                AsmOpcodes.NOP -> {}
                AsmOpcodes.LOADI -> intSlab[regBase + a] = imm16
                AsmOpcodes.MOV -> intSlab[regBase + a] = intSlab[regBase + b]
                AsmOpcodes.ADD -> intSlab[regBase + a] = intSlab[regBase + b] + intSlab[regBase + c]
                AsmOpcodes.SUB -> intSlab[regBase + a] = intSlab[regBase + b] - intSlab[regBase + c]
                AsmOpcodes.MULQ -> intSlab[regBase + a] = (intSlab[regBase + b] * intSlab[regBase + c]) shr 8
                AsmOpcodes.SINQ -> intSlab[regBase + a] = Mbin2RegisterVm.sinQ8Lut(intSlab[regBase + b])
                AsmOpcodes.LOADM -> {
                    if (cRaw >= Mbin2RegisterVm.SANDBOX_MEM_WORDS) {
                        trap = true
                        pc = count
                    } else {
                        intSlab[regBase + a] = intSlab[memBase + cRaw]
                    }
                }
                AsmOpcodes.STOREM -> {
                    if (cRaw >= Mbin2RegisterVm.SANDBOX_MEM_WORDS) {
                        trap = true
                        pc = count
                    } else {
                        intSlab[memBase + cRaw] = intSlab[regBase + a]
                    }
                }
                AsmOpcodes.JMP -> {
                    if (target >= count) {
                        trap = true
                        pc = count
                    } else {
                        pc = target
                    }
                }
                AsmOpcodes.JNZ -> {
                    if (intSlab[regBase + a] != 0) {
                        if (target >= count) {
                            trap = true
                            pc = count
                        } else {
                            pc = target
                        }
                    }
                }
                AsmOpcodes.JZ -> {
                    if (intSlab[regBase + a] == 0) {
                        if (target >= count) {
                            trap = true
                            pc = count
                        } else {
                            pc = target
                        }
                    }
                }
                AsmOpcodes.SPAWN3D -> {
                    if (spawnCount < MAX_SPAWNED) {
                        val idx = spawnBase + spawnCount
                        spawnXSlab[idx] = intSlab[regBase + a]
                        spawnYSlab[idx] = intSlab[regBase + b]
                        spawnZSlab[idx] = intSlab[regBase + c]
                        spawnCount++
                    }
                }
                AsmOpcodes.ROTY -> {
                    yawDeg = ((intSlab[regBase + b] * 360) shr 6) % 360
                    intSlab[regBase + a] = yawDeg
                }
                AsmOpcodes.EMIT -> {
                    if (emitCount < MAX_EMITTED) {
                        intSlab[emitBase + emitCount] = intSlab[regBase + a]
                        emitCount++
                    }
                }
                AsmOpcodes.HALT -> {
                    halted = true
                    pc = count
                }
                else -> {
                    trap = true
                    pc = count
                }
            }
        }

        val status = when {
            trap -> VM_STATUS_TRAP
            halted -> VM_STATUS_HALTED
            else -> VM_STATUS_GAS_LIMIT
        }
        slotSteps[slot] = steps
        slotSpawnCount[slot] = spawnCount
        slotEmitCount[slot] = emitCount
        slotYawDeg[slot] = yawDeg
        slotStatus[slot] = status
        return status
    }

    fun readRegister(slot: Int, generation: Int, regIndex: Int): Int =
        if (isSlotActive(slot, generation) && regIndex in 0 until Mbin2RegisterVm.REGISTER_COUNT) {
            intSlab[slot * INT_STRIDE + regIndex]
        } else 0

    fun readMemory(slot: Int, generation: Int, addr: Int): Int =
        if (isSlotActive(slot, generation) && addr in 0 until Mbin2RegisterVm.SANDBOX_MEM_WORDS) {
            intSlab[slot * INT_STRIDE + MEM_OFFSET + addr]
        } else 0

    fun readEmitted(slot: Int, generation: Int, index: Int): Int =
        if (isSlotActive(slot, generation) && index in 0 until slotEmitCount[slot]) {
            intSlab[slot * INT_STRIDE + EMIT_OFFSET + index]
        } else 0

    fun readSteps(slot: Int): Int = if (!disposed && slot in 0 until capacity) slotSteps[slot] else 0
    fun readYawDeg(slot: Int): Int = if (!disposed && slot in 0 until capacity) slotYawDeg[slot] else 0
    fun readEmitCount(slot: Int): Int = if (!disposed && slot in 0 until capacity) slotEmitCount[slot] else 0
    fun readSpawnCount(slot: Int): Int = if (!disposed && slot in 0 until capacity) slotSpawnCount[slot] else 0

    fun dispose() {
        if (disposed) return
        intSlab.fill(0)
        spawnXSlab.fill(0)
        spawnYSlab.fill(0)
        spawnZSlab.fill(0)
        activeFlags.fill(0)
        slotSteps.fill(0)
        slotSpawnCount.fill(0)
        slotEmitCount.fill(0)
        slotYawDeg.fill(0)
        slotStatus.fill(VM_STATUS_HALTED)
        freeTop = 0
        activeCount = 0
        _effectiveCapacity = 0
        disposed = true
    }

    private fun zeroSlot(slot: Int) {
        val intBase = slot * INT_STRIDE
        intSlab.fill(0, intBase, intBase + INT_STRIDE)
        val spawnBase = slot * MAX_SPAWNED
        spawnXSlab.fill(0, spawnBase, spawnBase + MAX_SPAWNED)
        spawnYSlab.fill(0, spawnBase, spawnBase + MAX_SPAWNED)
        spawnZSlab.fill(0, spawnBase, spawnBase + MAX_SPAWNED)
        slotSteps[slot] = 0
        slotSpawnCount[slot] = 0
        slotEmitCount[slot] = 0
        slotYawDeg[slot] = 0
        slotStatus[slot] = VM_STATUS_HALTED
    }

    companion object {
        const val DEFAULT_POOL_SLOTS = 16
        const val MAX_POOL_SLOTS = 256
        const val MAX_SPAWNED = 32
        const val MAX_EMITTED = 16

        const val VM_STATUS_HALTED = 0
        const val VM_STATUS_GAS_LIMIT = 1
        const val VM_STATUS_INVALID = 2
        const val VM_STATUS_TRAP = 3

        private const val MEM_OFFSET = Mbin2RegisterVm.REGISTER_COUNT
        private const val EMIT_OFFSET = Mbin2RegisterVm.REGISTER_COUNT + Mbin2RegisterVm.SANDBOX_MEM_WORDS
        private const val INT_STRIDE =
            Mbin2RegisterVm.REGISTER_COUNT + Mbin2RegisterVm.SANDBOX_MEM_WORDS + MAX_EMITTED
    }
}


