# RUN102 — MBC1 Single-Pass Validation and Decode

## Finding

The MBC1 decoder first called inspect(), which allocated an instruction IntArray to validate the program. decode() then allocated a second IntArray and decoded the same words again. This doubled transient instruction-array allocation on the decode path.

## Change

- Consolidate header, size, reserved-field, opcode, and instruction validation into one bounded decode routine.
- decode() now returns the validated instruction array produced by that routine instead of validating and allocating a second array.
- inspect() uses the same validation path and reports the instruction count, preserving one source of truth for binary acceptance.
- Keep the MBC1 wire format, opcode IDs, error messages, VM behavior, MGB3 envelope, and save compatibility unchanged.
- Add assertions for instruction count, malformed decode rejection, and empty-program inspection.

## Security and resource properties

- Header and payload limits are checked before instruction-array allocation.
- The instruction count is bounded by BytecodeVm.MAX_PROGRAM_WORDS.
- Exact payload length is checked using Long arithmetic before converting the count to Int.
- No native code execution, JNI, filesystem, network, or host capability is introduced.
- This change reduces transient allocation on decode; it does not claim a complete typed VM, function verifier, or resumable per-tick execution model.

## Validation

Run Android JVM tests, Debug and Release builds, R8 checks, and the existing RUN79–RUN93 acceptance workflow on this branch. Keep the PR Draft until the exact HEAD passes all required checks.
