# Mungil Language, Bytecode & Assembly Specification

**Status:** current implementation inventory + staged design specification. Proposed features are explicitly marked; this document does not claim a complete high-level language or native compiler exists.

**Repository baseline:** `72cab9f70d66b066fbf00ffc46623e8f1c25554e` (PR #111 merged); follow-up hardening is tracked in PR #112.

## 1. Architectural decision

MungilEngine already contains two TypeScript execution paths:
- A legacy 16-bit instruction bytecode compiler/verifier/interpreter.
- A 32-bit register-oriented assembly DSL, MBIN2 binary container, static verifier and gas-limited register VM.

These are distinct generations and must remain explicitly versioned. Do not silently reinterpret legacy opcodes or merge both formats into one ambiguous decoder.

The C99 portable core and its WebAssembly bridge are separate simulation/runtime components. The current WASM build is not the MBIN2 VM and does not imply a general-purpose Mungil source compiler exists.

## 2. Current verified implementation inventory

| Capability | Source | Current boundary |
|---|---|---|
| Legacy bytecode | `src/engine/bytecode.ts` | 16-bit words, 4-bit opcode, 12-bit operand; NOP/SET/ADD/SUB/SAY/SPAWN/END |
| Register assembly DSL | same | R0–R15; 32-bit instruction words |
| Sandbox RAM | same | 64 words, M0–M63 |
| Instruction budget | same | Max 512 program words; runtime gas/step cap |
| Arithmetic | same | ADD/SUB/MULQ and Q8.8 fixed-point operations |
| Deterministic trig | same | 64-entry Q8.8 sine lookup table |
| Control flow | same | JMP/JNZ/JZ with labels/PC targets |
| Engine operations | same | SPAWN3D, ROTY, EMIT |
| Binary container | same | MBIN2 magic, instruction count, little-endian 32-bit words, FNV-1a integrity checksum |
| Verification | same | opcode, register, memory and jump-bound checks |
| Execution | same | deterministic register VM with trap result and bounded steps |
| Compression | same and storage modules | MPAK7 RLE is a separate asset codec, not an instruction encoding |
| Typed `.mg` compiler & IR | `src/engine/mungilLang.ts` | Bounded lexer/parser (source/token/depth caps), typed checker (`i32`, `q8`, `bool`, `void`), capability gating, deterministic Typed IR optimizer (constant folding + pure DCE), reference IR oracle, and MBIN2 register lowering (`to_q8`/`from_q8`, `sinq`, `mulq`, `spawn3d`, `roty`, `emit`) |
| Portable C99 | `portable-core/` | Native simulation, 3D math/scene primitives, bounded save (`MNG1` v2) and RLE APIs (`portable-core/include/mungil/mungil.h`) |
| WASM bridge | `portable-core/src/wasm_bridge.c` | Narrow C99 API bridge; not a bytecode VM |

### Important distinctions

- Assembly DSL means a textual instruction notation for the custom Mungil register VM. It is not x86-64/ARM64 assembler.
- MBIN2 is the current custom VM instruction container, not a general asset bundle and not WebAssembly.
- MPAK7 is an asset compression format, not executable code.
- MNG1 is the portable save format, not bytecode.
- CRC32/FNV-1a detect accidental corruption; they do not authenticate an untrusted publisher. Use signatures or authenticated hashes where provenance/authenticity is required.
- The `.mg` Typed IR compiler and differential IR-vs-MBIN2 VM oracle are implemented in `src/engine/mungilLang.ts` and tested in `src/game/mungilLang.test.ts`; native machine-code generation (LLVM/ARM64/x86-64), JIT, and `.mg` -> WebAssembly compilation remain planned targets.

## 2.1 Additional hardening after PR #111

The follow-up hardening slice adds the following safeguards while preserving valid legacy instruction encodings:

- The register VM verifier rejects non-zero reserved operand bits for NOP, HALT, MOV, SINQ, ROTY, LOADM, STOREM, JMP and EMIT.
- The register VM normalizes non-finite step budgets to a finite default and caps finite budgets at 4,096 steps.
- The register VM safely blocks non-Uint32Array runtime inputs rather than dereferencing untrusted values.
- The legacy 16-bit compiler enforces exact operand arity, strict decimal 12-bit operands and zero-operand NOP/END/HALT forms.
- The legacy compiler returns no instruction stream if any source line is invalid; it no longer exposes a partial program after a compile error.
- Regression tests cover malformed reserved bits, non-finite gas budgets, invalid runtime input, malformed legacy operands and valid legacy compatibility.

These checks are a hardening increment, not a complete typed language, CFG proof, native compiler or JIT.

## 3. Current MBIN2 v2 wire layout

All offsets are byte offsets. No C/TypeScript struct layout is serialized.

| Offset | Width | Field | Encoding |
|---:|---:|---|---|
| 0 | 5 | Magic | ASCII `MBIN2` |
| 5 | 2 | Instruction count | unsigned 16-bit, big-endian |
| 7 | count × 4 | Instructions | unsigned 32-bit words, little-endian |
| 7 + count × 4 | 4 | Checksum | FNV-1a 32-bit, little-endian |

Current limits:
- Maximum instruction count: 512.
- Maximum assembly source: 65,536 UTF-16 code units (source parser bound).
- Register count: 16.
- Sandbox memory: 64 words.
- Every decoded byte length must equal `7 + count * 4 + 4`.
- Decoder rejects wrong magic, invalid length and checksum mismatch.

MBIN2 is an existing format. Any incompatible future change must use a new magic/version or an explicit versioned header; never silently change the meaning of MBIN2.

## 4. Register instruction encoding

The 32-bit word is laid out as:

```text
31..24 opcode | 23..16 operand A | 15..8 operand B | 7..0 operand C
```

Immediate and branch forms reuse low-order fields as specified by the opcode. Signed LOADI immediates are 16-bit two's-complement values.

| Mnemonic | Opcode | Operands | Purpose |
|---|---:|---|---|
| NOP | 0x00 | none | No operation |
| LOADI | 0x01 | Rd, imm16 | Load signed immediate |
| MOV | 0x02 | Rd, Rs | Register copy |
| ADD | 0x03 | Rd, Rs1, Rs2 | Integer addition |
| SUB | 0x04 | Rd, Rs1, Rs2 | Integer subtraction |
| MULQ | 0x05 | Rd, Rs1, Rs2 | Q-format multiplication |
| SINQ | 0x06 | Rd, Rs | Q8.8 sine LUT |
| LOADM | 0x07 | Rd, Mslot | Read bounded sandbox RAM |
| STOREM | 0x08 | Rs, Mslot | Write bounded sandbox RAM |
| JMP | 0x09 | absolute PC | Unconditional jump |
| JNZ | 0x0A | Rs, absolute PC | Jump when nonzero |
| JZ | 0x0B | Rs, absolute PC | Jump when zero |
| SPAWN3D | 0x0C | Rx, Ry, Rz | Emit a bounded 3D spawn record |
| ROTY | 0x0D | Rd, Rs | Convert/apply supported yaw operation |
| EMIT | 0x0E | Rs | Emit value to result log |
| HALT/END | 0x0F | none | Terminate execution |

This table documents the current VM contract. Any semantic correction needs regression fixtures and explicit compatibility review.

## 5. Compiler and verifier invariants

The assembler must:
1. Reject non-string and oversized source.
2. Strip comments without changing operand meaning.
3. Validate labels, duplicate labels and forward references.
4. Enforce exact operand arity for each mnemonic.
5. Reject unknown mnemonics and malformed registers/immediates.
6. Reject RAM slots outside M0–M63 during compilation, not only during VM verification.
7. Reject programs over 512 instructions without truncating.
8. Never expose a partial instruction stream or runnable binary when compilation has errors.
9. Validate jump targets against the final instruction stream.
10. Preserve deterministic output for identical source and compiler version.

The static verifier must reject:
- Empty/oversized instruction streams.
- Illegal opcodes.
- Register indexes outside R0–R15.
- RAM indexes outside M0–M63.
- Branch targets outside the instruction stream.
- Unsupported instruction encodings/reserved bits.
- Programs without an accepted terminal instruction.

The VM must:
- Verify before executing untrusted bytes.
- Enforce a finite fuel/gas budget per invocation.
- Return structured traps; never allow an instruction to access host pointers.
- Bound logs, spawn outputs and all result collections.
- Avoid unbounded allocation in the execution loop.
- Define overflow and integer semantics identically on all supported backends.

## 6. High-level typed `.mg` language (implemented L4 subset & design target)

The illustrative full-studio module syntax below (`system`, `Vec2`, struct fields) remains a forward design example; **the implemented typed `.mg` v1 subset (`src/engine/mungilLang.ts`)** provides:

- **Lexer & Parser (`parseMungilSource`)**: deterministic token/node/nesting bounds (`64 KiB` source, `4,096` tokens, `24` depth levels), `module`, `cap` capability declarations, typed `const`, `fn` declarations, `let` bindings, assignments, `if`/`else`, bounded `while` loops, `return`, and structured diagnostics (`MGL001`–`MGL050`) with source spans. Any compile error yields `ast: null`, `ir: null`, and no assembly/MBIN2 artifact.
- **Type & Capability Checker**: strict `i32`, `q8` (Q8.8 fixed-point), `bool`, and `void` checking with explicit `to_q8` / `from_q8` conversions, cycle rejection (`MGL041`), guaranteed return-path CFG validation (`MGL040`), and explicit capability gating (`emit`, `spawn3d`, `roty`, `mem`).
- **Typed IR, Optimizer & Differential Lowering**: SSA-style deterministic IR (`optimizeTypedIr` with constant folding and pure-instruction dead-code elimination), an executable reference IR evaluator (`evaluateTypedIr`), and lowering (`lowerTypedIrToAssembly` / `compileMungilToMbin2`) targeting MBIN2 v2 including native runtime `to_q8` (`ADD` shift-doubling) and `from_q8` (`MULQ #1`) lowering. Differential tests in `src/game/mungilLang.test.ts` assert bit-exact parity between `evaluateTypedIr` and `runRegisterVm`.

Illustrative future studio module syntax (not yet part of the v1 `.mg` subset):

```text
module game.player

const MAX_HP: i32 = 100

fn apply_damage(current_hp: i32, damage: i32) -> i32 {
    return max(0, current_hp - damage)
}

system PlayerMovement {
    fn fixed_update(entity: EntityId, input: InputState, dt: Fixed) {
        let velocity: Vec2 = input.move_axis * Fixed.from_ratio(5, 1)
        physics.set_velocity(entity, velocity)
    }
}
```

### Language design requirements

- Explicit types and bounded integer/fixed-point types for deterministic simulation.
- Explicit floating-point domains for presentation/rendering; reject NaN/Infinity at public data boundaries.
- Modules, functions, constants, structs/enums and versioned imports.
- No implicit filesystem, network, process, reflection or arbitrary native access.
- No hidden dynamic allocation in deterministic fixed-step systems.
- Deterministic seeded RNG and defined overflow/rounding semantics.
- Structured diagnostics with source span, code, severity and actionable message.
- Capability-mediated host APIs.
- Stable serialization independent of compiler struct layout.

## 7. Future compiler pipeline

```text
.mg source
  -> lexer
  -> parser
  -> AST
  -> name resolution
  -> type/semantic checker
  -> control-flow validation
  -> typed Mungil IR
  -> deterministic optimization
  -> bytecode / WASM / native backend
  -> verifier
  -> sandbox runtime + capability-limited host ABI
```

Do not add every compiler stage in one PR. Each stage requires golden fixtures, negative tests, fuzzing and a versioned contract before the next stage depends on it.

## 8. Backend policy

| Backend | Role | Policy |
|---|---|---|
| Existing register VM | Small deterministic scripts | Keep bounded, verifier-first, no host pointers |
| WebAssembly | Standardized portable sandbox | Preferred portable target where toolchain/runtime tests exist |
| Native C99 | Core runtime | Existing portable-core implementation; stable C ABI |
| Native compiler output | Performance-sensitive native code | Evaluate LLVM/Clang or platform toolchains; benchmark and audit before enabling |
| ARM64/x86-64 assembly | Architecture-specific output | Generated backend artifact only; never canonical source |
| Shader IR (SPIR-V etc.) | GPU shader programs | Separate compiler/toolchain and trust boundary; not gameplay bytecode |

No JIT is authorized by this design. JIT requires a separate executable-memory, W^X, sandbox escape, code signing and platform policy review.

## 9. Host ABI and capabilities

Host functions must be versioned, typed and capability-gated. Initial capability groups may include:
- Entity/scene read and bounded mutation commands.
- Deterministic math and seeded random.
- Physics query/command interface.
- Animation state requests.
- Audio/VFX event emission.
- Read-only project/asset metadata access.

Not exposed directly:
- Raw process pointers or arbitrary memory offsets.
- Arbitrary file paths, shell/process launch or OS syscalls.
- Arbitrary network URLs, sockets or credentials.
- Unbounded allocation, threads or recursion.

Every call validates handle generation, argument shape, resource budget, permissions, cancellation and deadline.

## 10. Validation plan

| Area | Required tests |
|---|---|
| Lexer/parser | malformed tokens, nesting/depth caps, Unicode identifiers policy, fuzz corpus |
| Assembler | exact arity, labels, duplicate/prototype-like labels, invalid registers, immediates and RAM |
| Binary decoder | truncated/extended headers, invalid count, endian fixtures, checksum tamper, overflow |
| Verifier | illegal opcode, reserved bits, bad jumps, no HALT, unreachable/invalid blocks |
| VM | gas exhaustion, loops, overflow, result caps, repeated create/destroy |
| Determinism | golden binary, golden execution trace, replay across Node/browser/native |
| Safety | libFuzzer/AFL where supported, ASan/UBSan, malformed input and OOM caps |
| Compatibility | legacy 16-bit fixtures and MBIN2 v2 golden files remain readable |
| Performance | compile time, VM steps/sec, allocation count, peak memory, binary size |
| Security | capability denial, no pointer escape, no arbitrary I/O, no untrusted native execution |

## 11. Delivery sequence

- **L0 — Hardening (Implemented & Verified):** strict assembler arity, RAM bounds, no truncation, no executable artifact on errors.
- **L1 — Specification (Implemented & Verified):** freeze current legacy/MBIN2 contracts and add golden fixtures.
- **L2 — Verifier (Implemented & Verified):** control-flow, reserved-bit, terminal and resource validation.
- **L3 — Tooling (Implemented for disassembler/diagnostics):** disassembler, structured source-span diagnostics, deterministic IR/MBIN2 outputs.
- **L4 — Typed IR (Implemented v1 subset in `src/engine/mungilLang.ts`):** bounded grammar, AST, semantic/type/capability checks, CFG return check, deterministic Typed IR optimizer, reference IR oracle, and MBIN2 differential lowering.
- **L5 — WASM backend (Planned):** standardized portable `.mg` -> WASM compilation and host ABI.
- **L6 — Native backend evaluation (Planned):** compare direct C99, VM and compiler-generated native code.
- **L7 — Integration (Partial):** gameplay/AI/physics/animation/audio APIs through capability handles (`emit`, `spawn3d`, `roty`, `mem` wired in VM; full engine ECS structs staged).
- **L8 — Production (Partial):** differential IR-vs-VM tests and malformed input guards pass (`npm test`); external libFuzzer/AFL CI, package signing, and native benchmarks remain open.


## 12. Frozen compatibility fixtures — L1

The L1 compatibility baseline is executable regression evidence, not a proposed format change.

- Legacy 16-bit fixture: `SET 10 / ADD 5 / SAY 1 / END` encodes to `[0x100a, 0x2005, 0x4001, 0xf000]`; execution halts in four steps with R0=15 and R1=1.
- MBIN2 v2 fixture: `LOADI R0, #7 / ADD R1, R0, R0 / EMIT R1 / HALT` encodes to the exact 27-byte sequence asserted in `src/game/coreHardening.test.ts`.
- MBIN2 disassembly emits canonical absolute-PC branch operands. Reassembling valid disassembly must reproduce identical instruction words and MBIN2 bytes.
- Invalid or verifier-rejected instruction streams produce no disassembly source.
- These fixtures preserve the existing 16-bit legacy ISA and MBIN2 v2 wire layout. They do not imply a typed source compiler, IR, WASM backend or native code generation exists.
