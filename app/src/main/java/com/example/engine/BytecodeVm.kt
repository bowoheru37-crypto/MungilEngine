package com.example.engine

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

enum class BytecodeVmTermination { HALTED, COMPLETED, FUEL_EXHAUSTED, TRAPPED }
enum class BytecodeVmTrapCode { INVALID_BYTECODE }

data class BytecodeVmResult(
    val halted: Boolean,
    val steps: Int,
    val registers: IntArray,
    val log: List<String>,
    val termination: BytecodeVmTermination =
        if (halted) BytecodeVmTermination.HALTED else BytecodeVmTermination.COMPLETED,
    val trapCode: BytecodeVmTrapCode? = null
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

    fun compileBytecode(source: String): CompiledBytecode {
        if (source.length > MAX_SOURCE_CHARS) {
            return CompiledBytecode(intArrayOf(), listOf("Source exceeds the configured size limit."))
        }
        val lines = source.lines().mapIndexedNotNull { index, raw ->
            val line = raw.trim()
            if (line.isEmpty() || line.startsWith("#") || line.startsWith("//")) null
            else (index + 1) to line
        }
        val errors = ArrayList<String>()
        if (lines.size > MAX_PROGRAM_WORDS) {
            return CompiledBytecode(intArrayOf(), listOf("Program exceeds the instruction limit."))
        }
        val words = ArrayList<Int>(lines.size)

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
            return BytecodeVmResult(
                halted = true,
                steps = 0,
                registers = regs,
                log = validation.errors.take(MAX_LOG_ENTRIES),
                termination = BytecodeVmTermination.TRAPPED,
                trapCode = BytecodeVmTrapCode.INVALID_BYTECODE
            )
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
        val termination = when {
            halted -> BytecodeVmTermination.HALTED
            pc >= instructions.size -> BytecodeVmTermination.COMPLETED
            else -> BytecodeVmTermination.FUEL_EXHAUSTED
        }
        return BytecodeVmResult(halted, steps, regs, log, termination)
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

    fun unpackRleBytes(packed: ByteArray): String {
        if (
            packed.size < 5 ||
            packed.size > MAX_RLE_PACKED_BYTES ||
            (packed.size - 5) % 2 != 0
        ) return ""
        if (packed[0] != 0x4d.toByte() || packed[1] != 0x50.toByte() ||
            packed[2] != 0x41.toByte() || packed[3] != 0x4b.toByte() ||
            packed[4] != 0x37.toByte()) return ""

        // First pass validates every run and computes the exact output size. Never
        // reserve the global 16 MiB limit merely because the encoded input is large.
        var expandedBytes = 0L
        var index = 5
        while (index < packed.size) {
            val count = packed[index].toInt() and 0xFF
            if (count == 0 || expandedBytes > MAX_RLE_UNPACKED_BYTES.toLong() - count) return ""
            expandedBytes += count.toLong()
            index += 2
        }

        // One exact-size output allocation; avoid ByteArrayOutputStream's growth
        // buffers and toByteArray() copy on memory-constrained Android devices.
        val output = ByteArray(expandedBytes.toInt())
        var outputOffset = 0
        index = 5
        while (index < packed.size) {
            val count = packed[index].toInt() and 0xFF
            val value = packed[index + 1]
            output.fill(value, outputOffset, outputOffset + count)
            outputOffset += count
            index += 2
        }

        return try {
            Charsets.UTF_8.newDecoder()
                .onMalformedInput(java.nio.charset.CodingErrorAction.REPORT)
                .onUnmappableCharacter(java.nio.charset.CodingErrorAction.REPORT)
                .decode(java.nio.ByteBuffer.wrap(output))
                .toString()
        } catch (_: java.nio.charset.CharacterCodingException) {
            ""
        }
    }

    private val VALID_OPCODES = setOf(
        BytecodeOpcodes.NOP, BytecodeOpcodes.SET, BytecodeOpcodes.ADD,
        BytecodeOpcodes.SUB, BytecodeOpcodes.SAY, BytecodeOpcodes.SPAWN,
        BytecodeOpcodes.END
    )
    private const val MAX_LOG_ENTRIES = 256
}

object MungilEngineApi {
    fun runCommandSummary(command: String): String {
        val trimmed = command.trim()
        return when {
            trimmed.startsWith("E.create") -> "Spawned entity via $trimmed"
            trimmed.startsWith("E.move") -> "Displaced actor via $trimmed"
            trimmed.startsWith("E.on") -> "Bound No-Code event rule via $trimmed"
            trimmed.startsWith("E.playSound") -> "Triggered AudioTrack SFX via $trimmed"
            trimmed.startsWith("E.setMode") -> "Switched render pipeline via $trimmed"
            trimmed.startsWith("E.setPhysics") -> "Applied physics profile via $trimmed"
            trimmed.startsWith("E.cameraShake") -> "Queued camera impulse via $trimmed"
            else -> "Executed MungilE command: $trimmed"
        }
    }
}
