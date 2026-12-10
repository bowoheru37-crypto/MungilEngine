# Mungil Portable Number Theory v1

**Status:** implemented optional C99 library slice; not a cryptographic API and not exposed as a .mg intrinsic or cross-backend ABI.

Source: `portable-core/src/number_theory.c`  
Header: `portable-core/include/mungil/number_theory.h`  
Tests: `portable-core/tests/test_number_theory.c`  
Vectors: `portable-core/tests/number_theory_conformance_v1.json`

## Operations

- Unsigned 64-bit greatest common divisor (Euclidean algorithm).
- Least common multiple with checked multiplication; output remains unchanged on overflow.
- Integer square root using division-based comparisons, avoiding overflow from squaring candidate values.
- Modular multiplication using add-and-double arithmetic without compiler-specific 128-bit integer extensions.
- Modular exponentiation by repeated squaring.
- Deterministic Miller–Rabin primality testing over the entire unsigned 64-bit domain, using the established seven-base witness set and small-prime prechecks.

## Semantics and failure behavior

- Inputs are unsigned 64-bit integers.
- A zero modulus is rejected. The modulus-one result follows ordinary modular arithmetic and is zero.
- GCD(0, 0) is zero; LCM with either operand zero is zero.
- LCM overflow returns a range error and does not overwrite the caller's output.
- Null output pointers return an argument error.
- Primality returns false for values below two.
- No heap allocation, recursion, mutable global state, external dependency or compiler-specific 128-bit extension is required.
- Runtime is bounded by the fixed 64-bit width. Modular multiplication uses at most 64 add/double rounds; modular exponentiation uses at most 64 exponent rounds; Miller–Rabin uses seven witnesses.

## Security boundary

These functions are mathematical utilities. They are **not** a production cryptographic implementation: they do not provide constant-time guarantees, key generation, secure random numbers, side-channel hardening, protocol validation or vetted cryptographic composition. Production cryptography must use an audited, fit-for-purpose implementation.

## Verification

The dedicated test target covers GCD/LCM, overflow preservation, integer-square-root boundary behavior, modular arithmetic near UINT64_MAX, modular exponentiation, a known strong pseudoprime and a large 64-bit prime. The JSON vectors are portable data fixtures for future TypeScript, Kotlin, WASM and language-level adapters; the current C tests are not yet a multi-backend differential harness.

## Build

```sh
cmake -S portable-core -B build/portable -DMUNGIL_BUILD_TESTS=ON
cmake --build build/portable --config Release
ctest --test-dir build/portable --output-on-failure
```

## References

1. R. Crandall and C. Pomerance, *Prime Numbers: A Computational Perspective*, 2nd ed., Springer, https://doi.org/10.1007/978-0-387-25282-7 — computational number theory and primality testing.
2. M. O. Rabin, *Probabilistic Algorithm for Testing Primality*, Journal of Number Theory 12 (1980), https://doi.org/10.1016/0022-314X(80)90084-0 — Miller–Rabin primality test.
3. J. Sorenson and J. Webster, *Strong Pseudoprimes to Twelve Prime Bases*, Mathematics of Computation, https://www.ams.org/journals/mcom/2015-84-292/S0025-5718-2015-02937-7/ — pseudoprime bounds and primality-test context.
4. IEEE, *IEEE Standard for Floating-Point Arithmetic* (IEEE 754-2019), https://standards.ieee.org/ieee/754/6210/ — floating-point rules relevant to mixed numeric code; this module itself uses integer arithmetic.
