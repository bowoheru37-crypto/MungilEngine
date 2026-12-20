# Mungil deterministic execution and seeded RNG v1

**Status:** implemented for Typed IR, WebAssembly and C99; Kotlin exposes the same primitive and golden vectors. MBIN2 v2 instruction encoding is unchanged and does not currently contain XOR/shift opcodes needed to lower this intrinsic.

## Arithmetic contract

- `i32` operations use two's-complement 32-bit wrap semantics.
- `rng_next(state: i32) -> i32` performs exactly one xorshift32 state transition.
- The incoming `i32` is interpreted as an unsigned 32-bit bit pattern.
- A zero input is replaced with `0x6D2B79F5` before the transition, preventing the absorbing all-zero xorshift state.
- The transition is `x ^= x << 13; x ^= x >>> 17; x ^= x << 5`, with every operation modulo 2^32.
- The resulting 32-bit pattern is returned as signed `i32`; no floating-point conversion is involved.
- Repeated draws must thread the previous result into the next call. Independent streams require independent caller-owned states.
- This generator is deterministic and non-cryptographic. It must not be used for secrets, tokens, authentication, or security decisions.

## Golden vectors

| Input state (signed i32) | Next state (signed i32) |
|---:|---:|
| 0 | 1085196063 |
| 1 | 270369 |
| 123456789 | -1579999415 |
| -1 | 253983 |
| 1085196063 | -1847587815 |

These vectors are shared by the TypeScript reference implementation, generated WASM/C99 execution and Kotlin implementation. The C99 backend uses unsigned arithmetic and an explicit bit-preserving conversion to avoid signed-overflow undefined behavior. WebAssembly uses `i32.shl`, `i32.shr_u` and `i32.xor`.

## Compatibility boundary

- No change to MBIN2 v2 or the legacy 16-bit bytecode wire format.
- `rng_next` is a Typed IR intrinsic. The MBIN2 assembler backend must continue to reject it explicitly until an encoding-compatible implementation exists; do not silently lower it to a different random algorithm.
- Existing MBIN2 verifier and VM bounds remain unchanged.
- WASM Host ABI v1 and C99 ABI v1 are unchanged; the intrinsic has no host imports, mutable global state, or hidden seed source.

## Remaining language work

This increment does not complete first-class `struct`, fixed-size `vector`/matrix types, field/index layout, aggregate serialization, or Kotlin execution of arbitrary Typed IR. Those require a separately specified versioned type/layout ABI and shared golden fixtures before backend lowering. The current scalar `i32`/`q8`/`bool`/`void` contract remains authoritative; existing Q8 geometry intrinsics are not equivalent to first-class vector values.
