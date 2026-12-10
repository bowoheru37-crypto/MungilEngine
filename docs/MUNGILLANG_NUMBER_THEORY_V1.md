# Mungil Portable Number Theory v1

**Status:** optional C99 library slice; not yet a .mg intrinsic or MBIN2/WASM/Kotlin ABI feature.

Source: portable-core/src/number_theory.c  
Header: portable-core/include/mungil/number_theory.h  
Tests: portable-core/tests/test_number_theory.c

## Implemented primitives

- Euclidean GCD for unsigned 64-bit integers.
- Overflow-checked LCM; output remains unchanged on overflow.
- Floor integer square root using division-based comparisons (no multiplication overflow).
- Modular multiplication using portable add-and-double arithmetic; no compiler-specific 128-bit integer extension.
- Modular exponentiation by squaring.
- Deterministic Miller-Rabin primality test for the full uint64 domain using the established seven-base set, preceded by small-prime checks.

## Resource and correctness properties

No heap allocation, recursion, external dependencies or global mutable state. Arithmetic is unsigned and avoids undefined signed overflow. Modular addition maintains operands below the modulus, including moduli near UINT64_MAX. GCD is logarithmic; integer square root is bounded to 32 binary-search iterations; modular multiply is at most 64 bit-steps; modular exponentiation is bounded by the exponent bit width. Miller-Rabin uses a fixed base count and bounded modular exponentiation.

## Tests

Tests include zero and boundary cases, LCM overflow with output preservation, UINT64_MAX integer square root, modular multiplication near UINT64_MAX, modular exponentiation, a strong pseudoprime regression, the largest known prime below 2^64, and UINT64_MAX composite rejection.

Run the portable-core CMake build and CTest suite as documented in the repository's portable-core workflow. GCC/Clang CI is the authoritative compiler validation.

## Research references

1. NIST Digital Library of Mathematical Functions, Chapter 27, Functions of Number Theory: https://dlmf.nist.gov/27
2. J. R. Shewchuk, Adaptive Precision Floating-Point Arithmetic and Fast Robust Geometric Predicates, Discrete & Computational Geometry 18 (1997): https://doi.org/10.1007/PL00009321
3. IEEE 754-2019: https://standards.ieee.org/ieee/754/6210/

## Boundaries

This is not arbitrary-precision integer arithmetic, symbolic algebra, factorization, cryptography or proof-assistant functionality. Modular arithmetic primitives are not by themselves a production cryptography API. Big integers and cryptographic operations require separately specified algorithms, side-channel analysis and audited implementations. These functions are not yet exposed to .mg or cross-backend verified.
