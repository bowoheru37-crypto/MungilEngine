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
            val parts = line.split(Regex("\\s+"))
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

    fun createSeedRng(seed: Int): () -> Float {
        var state = if (seed == 0) 0x6D2B79F5 else seed
        return {
            state = state xor (state shl 13)
            state = state xor (state ushr 17)
            state = state xor (state shl 5)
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
        if (!packed.copyOfRange(0, 5).contentEquals("MPAK7".encodeToByteArray())) return ""
        val initialCapacity = minOf(MAX_RLE_UNPACKED_BYTES.toLong(), (packed.size - 5L) * 2L).toInt()
        val out = java.io.ByteArrayOutputStream(initialCapacity)
        var i = 5
        while (i < packed.size) {
            val count = packed[i].toInt() and 0xFF
            if (count == 0 || out.size().toLong() + count > MAX_RLE_UNPACKED_BYTES) return ""
            val value = packed[i + 1]
            repeat(count) { out.write(value.toInt()) }
            i += 2
        }
        return try {
            Charsets.UTF_8.newDecoder()
                .onMalformedInput(java.nio.charset.CodingErrorAction.REPORT)
                .onUnmappableCharacter(java.nio.charset.CodingErrorAction.REPORT)
                .decode(java.nio.ByteBuffer.wrap(out.toByteArray()))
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

    fun verifyAssemblyBytecode(instructions: IntArray): BytecodeValidation {
        val errors = ArrayList<String>()
        if (instructions.isEmpty()) errors.add("Empty instruction stream")
        if (instructions.size > MAX_PROGRAM_WORDS) {
            errors.add("Program exceeds $MAX_PROGRAM_WORDS-instruction cap")
        }
        var hasHalt = false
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
            if (op == AsmOpcodes.HALT) hasHalt = true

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
        if (!hasHalt) errors.add("Missing terminal HALT instruction")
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

        val verification = if (skipVerify) BytecodeValidation(true, emptyList()) else verifyAssemblyBytecode(instructions)
        val checksum = computeWordsChecksumHex(instructions)

        if (!verification.valid && verification.errors.any { !it.contains("Missing terminal HALT") }) {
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
            val a = (word ushr 16) and 0xFF
            val b = (word ushr 8) and 0xFF
            val c = word and 0xFF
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
                    if (c >= SANDBOX_MEM_WORDS) {
                        trap = RegisterVmTrap.TRAP_MEM_OOB
                        pc = instructions.size
                    } else {
                        regs[a] = mem[c]
                    }
                }
                AsmOpcodes.STOREM -> {
                    if (c >= SANDBOX_MEM_WORDS) {
                        trap = RegisterVmTrap.TRAP_MEM_OOB
                        pc = instructions.size
                    } else {
                        mem[c] = regs[a]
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
}

