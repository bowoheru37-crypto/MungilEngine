# Mungil Language and Runtime

## Execution direction

```text
.mg source
   -> bounded lexer/parser and type checking
   -> typed intermediate representation
   -> supported lowering / backend
   -> MBIN2 v2 or selected WASM/C99 integration
   -> bounded verifier/runtime/host adapter
```

Not every source construct is supported by every backend. Consult the compiler and backend tests before assuming parity.

## Keep formats distinct

- **Legacy bytecode:** separately versioned 16-bit instruction-word format.
- **MBIN2 v2:** custom 32-bit register-VM instruction container.
- **MPAK7:** asset package/compression format, not executable code.
- **MNG1:** world/save serialization format, not bytecode.
- **WebAssembly:** separate sandboxed target, not an alternate spelling of MBIN2.
- **MGC1:** compact language/container format; it does not redefine MBIN2 v2.

## MBIN2 v2 safety envelope

The current contract specifies a five-byte magic, bounded instruction count, 32-bit instruction words and checksum. The VM has 16 registers and bounded sandbox memory. Verification checks opcode/operand validity, register and memory bounds, jump targets and terminal HALT placement. Inputs must have exact expected length and valid checksum. Execution is constrained by a finite step/gas budget and traps on invalid execution.

Do not change the wire layout or verifier semantics without a versioned compatibility proposal and golden regression fixtures.

## WebAssembly boundary

WASM Host ABI v1 uses the `mungil.v1` namespace and an explicit allowlist of imports. Runtime preflight rejects unsupported imports, unsafe memory layouts and start sections that could execute before fuel accounting. ABI v0 remains an explicit compatibility path where enabled by policy.

## Determinism and portability

The language semantics and cross-target behavior are versioned. Changes to arithmetic, evaluation order, RNG or host capabilities require matching fixtures and compatibility review. C99 and WASM adapters cover selected portable operations; their existence does not imply complete source-language execution or module parity.

## Polyglot bindings

Python, LuaJIT and Go bindings should be described according to the ABI operations they actually expose. A native ABI adapter is not automatically a full Mungil compiler, module loader or MBIN2 execution SDK.

Canonical references: [Engine Technical Contracts](../ENGINE_TECHNICAL_CONTRACTS.md), [Polyglot Interoperability](../MUNGIL_POLYGLOT_INTEROPERABILITY_V1.md), [Native C ABI](../MUNGIL_NATIVE_C_ABI_V1.md), and [Language portability and size](../MUNGIL_LANGUAGE_PORTABILITY_AND_SIZE.md).
