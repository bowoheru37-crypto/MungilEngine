# Mungil Compact Container (MGC1)

Status: experimental, opt-in, version 1. This format is a compact transport/container encoding for the existing Mungil 32-bit register ISA. It is not a new instruction set and does not replace MBIN2 v2 or the legacy 16-bit bytecode.

## Design constraints

- Preserve the exact decoded 32-bit instruction words and existing VM behavior.
- Decode into the canonical `Uint32Array`, then run the existing `verifyAssemblyBytecode` verifier before execution.
- Reject malformed headers, unknown opcodes, nonzero reserved bits, truncation, trailing payload, checksum mismatch, invalid branch targets, missing HALT and over-limit instruction counts.
- Never return partial executable bytes after compilation or verification errors.
- Keep MBIN2 v2 and legacy 16-bit encodings byte-for-byte unchanged.
- Do not add runtime dependencies, JIT, native code execution, or ambient OS capabilities.

## MGC1 wire format

All offsets are byte offsets.

| Offset | Width | Field | Encoding |
|---:|---:|---|---|
| 0 | 4 | Magic/version | ASCII `MGC1` |
| 4 | 2 | Instruction count | unsigned 16-bit, big-endian; 1..512 |
| 6 | variable | Instruction stream | opcode-specific 1, 2, or 3-byte records |
| end - 4 | 4 | Checksum | FNV-1a over header and instruction stream, uint32 little-endian |

MGC1 uses the high nibble of the first byte for the 4-bit register ISA opcode and the low nibble for the first register operand where applicable.

| Instruction family | Encoded size | Payload |
|---|---:|---|
| NOP, HALT | 1 byte | opcode nibble; low nibble must be zero |
| EMIT | 1 byte | opcode + register nibble |
| MOV, SINQ, ROTY | 2 bytes | opcode + destination; second byte is source nibble |
| ADD, SUB, MULQ, SPAWN3D | 2 bytes | opcode + destination; second byte packs two register nibbles |
| LOADM, STOREM | 2 bytes | opcode + register; second byte is RAM slot 0..63 |
| LOADI | 3 bytes | opcode + register; signed immediate16 big-endian |
| JMP | 3 bytes | opcode; absolute target16 big-endian |
| JNZ, JZ | 3 bytes | opcode + condition register; absolute target16 big-endian |

The decoder reconstructs the exact original 32-bit instruction words. The canonical verifier remains responsible for register bounds, memory bounds, branch bounds, reserved bits and terminal HALT. The checksum is corruption detection, not authentication or a cryptographic signature.

## Size model

For N instructions, MBIN2 v2 occupies `11 + 4N` bytes. MGC1 occupies `10 + sum(encodedInstructionSize) ` bytes. Theoretical payload savings are 25% for all three-byte instructions and up to 75% for one-byte instructions; real savings depend on the opcode mix. MGC1 is expected to be smaller for ordinary Mungil programs because most arithmetic/register operations encode in one or two bytes.

The compiler must report raw MGC1 size, MBIN2 size, and optional compressed distribution size separately. Compression is an optional outer packaging step and must not be presented as a reduction in runtime memory or decoded instruction count.

## Portability and compatibility

MGC1 is endian-stable: count and immediates are explicitly big-endian, checksum is explicitly little-endian, and no host-native struct layout is serialized. Decoding is implemented in the TypeScript reference runtime first. Native C99, Kotlin/Android and WASM host adapters must not claim MGC1 support until they have independent decoders and shared golden vectors.

Existing readers continue to consume MBIN2 v2. MGC1-aware readers may consume MGC1 and expand it to the canonical ISA. A format identifier must always accompany packaged code; readers must never guess a format based on file size.

## Acceptance tests

- Lossless encode/decode for every currently supported opcode.
- Deterministic byte-for-byte output.
- MGC1 and MBIN2 execution parity on identical decoded instruction words.
- Corrupt checksum, bad magic, truncated record, trailing payload, invalid opcode and reserved-bit rejection.
- Instruction count, branch target, memory slot and terminal HALT validation through the canonical verifier.
- Compilation failure returns zero executable bytes.
- Exact-head typecheck, full tests and cross-target golden tests before production status.

## Future language design (not part of MGC1)

The long-term Mungil language should retain a small, stable core and make advanced facilities opt-in:
- explicit fixed-width integer and fixed-point types; optional float types with specified IEEE behavior;
- structs, enums, fixed-size vectors and slices with explicit ownership/lifetime rules;
- deterministic module graph, versioned imports and capability manifests;
- no implicit filesystem, process, network, reflection, pointer or kernel access;
- portable Typed IR with independently versioned MBIN2, MGC1, WASM and future native backends;
- standard library split into `core` (zero dependency) and optional platform adapters;
- reproducible builds, content-addressed modules, dead-code elimination, constant pooling and symbol stripping;
- resource budgets for compile time, stack, heap, recursion/call depth, loop fuel, IO and host calls.

A language feature is complete only when semantics, diagnostics, security bounds, reference evaluation, backend parity, documentation and conformance tests agree. Native code and JIT remain excluded until a separate security and portability review approves them.
