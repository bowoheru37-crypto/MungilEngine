# RUN103 — VM Termination Semantics and Bounded RLE Decode

## Audit findings

### VM execution result ambiguity

The VM exposed only a boolean `halted`. A program that reached its instruction limit and a program that naturally reached the end without an END opcode both returned `halted=false`. Invalid bytecode returned `halted=true`, which could be mistaken for a normal END instruction. Callers could not reliably distinguish normal completion, explicit halt, fuel exhaustion, and a rejected program.

### RLE decoder memory reservation

The RLE decoder initialized a growable output stream using a capacity estimate derived from encoded pair count, capped at the full 16 MiB output limit. A small decoded payload with a large but bounded encoded representation could therefore reserve substantially more memory than its actual expansion required. The growable stream and `toByteArray()` also created avoidable buffer/copy pressure.

## Changes

- Add explicit `BytecodeVmTermination`: `HALTED`, `COMPLETED`, `FUEL_EXHAUSTED`, and `TRAPPED`.
- Add `BytecodeVmTrapCode.INVALID_BYTECODE` while preserving the existing result fields and constructor compatibility through defaulted fields.
- Distinguish explicit END, natural program completion, exhausted step budget, and invalid input.
- Validate all RLE run pairs and compute exact expanded byte count before allocating output.
- Allocate one exact-size output byte array and fill it in a second bounded pass.
- Decode UTF-8 with malformed/unmappable input reporting as before.
- Add tests for termination states, late malformed runs, and large low-expansion RLE payloads.

## Safety and compatibility

- Existing MBC1 wire format, opcodes, instruction limits, step limits, RLE magic, and valid RLE content remain unchanged.
- No native execution, JNI, filesystem, network, or new host capability is introduced.
- Existing `halted`, `steps`, `registers`, and `log` result fields remain available.
- The new termination field is additive. Callers should migrate to it when they need to distinguish fuel exhaustion from normal completion.
- This is still a small bounded interpreter, not yet a complete typed programming language, compiler IR, function system, or WASM runtime.

## Validation required

Run Android JVM tests, Debug/Release builds, R8, MBC1 malformed-input fuzzing, and RUN79–RUN93 acceptance on the exact branch HEAD. Physical-device memory/thermal tests remain separate. Keep the PR Draft until required CI passes.
