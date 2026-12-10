# Mungil Portable Numerics v1

**Status:** implemented optional C99 library slice; not yet exposed as a .mg intrinsic or MBIN2/WASM Host ABI operation.

Source: portable-core/src/numerics.c  
Header: portable-core/include/mungil/numerics.h  
Tests: portable-core/tests/test_numerics.c

## Scope

This module supplies two bounded numerical-calculus primitives without heap allocation, recursion, global state or third-party dependencies:

- Adaptive Simpson 1/3 quadrature with an explicit fixed-capacity DFS stack, sample reuse, caller-controlled absolute/relative tolerances, evaluation ceiling and depth ceiling.
- Bisection root finding with a finite sign-changing bracket, explicit x/f tolerances and a hard iteration ceiling.

The public result reports value, estimated absolute error, callback evaluations and accepted intervals. All output structures are written only after successful completion. Invalid inputs, non-finite samples, unrepresentable subdivisions and budget exhaustion return an error; no partial approximation is returned as success.

## Limits and memory

- Maximum quadrature evaluations: 4096.
- Maximum quadrature depth: 20.
- Maximum root iterations: 128.
- Quadrature stack: 21 fixed frames on the caller's stack; no dynamic allocation.
- Root finding evaluates at most two endpoints plus the configured midpoint iterations.
- The callback must be deterministic and side-effect-free if reproducible behavior is required.

The static library is modular. Applications that do not reference these functions do not pull their object code from a conventional static archive. WASM export lists remain unchanged until a versioned host ABI and .mg lowering are implemented.

## Numerical semantics

Adaptive Simpson compares the sum of two half-interval estimates against the whole-interval estimate and uses abs(delta)/15 as the standard local error estimator. Accepted intervals use Richardson correction. Accepted contributions and error estimates use compensated summation. The estimate is not a rigorous proof bound; discontinuities, singularities and highly oscillatory functions require domain analysis and possibly a different integrator.

Bisection requires a valid finite sign-changing bracket (or a root at an endpoint). It does not assume differentiability and is robust but linearly convergent. It returns capacity exhaustion instead of silently claiming convergence.

All callback outputs and intermediate values must be finite. Reversed integration bounds preserve the sign of the integral. Equal bounds return exact zero without callback evaluation.

## Verification

The dedicated C test target covers polynomial integration and reversed bounds, zero-width interval behavior, evaluation/depth budget fail-closed behavior, non-finite callback sample rejection, cubic root convergence, invalid brackets and iteration exhaustion, and output preservation on failure.

Build using the existing portable-core CMake configuration:

```sh
cmake -S portable-core -B build/portable -DMUNGIL_BUILD_TESTS=ON
cmake --build build/portable --config Release
ctest --test-dir build/portable --output-on-failure
```

## Research and standards references

1. IEEE, IEEE Standard for Floating-Point Arithmetic (IEEE 754-2019), https://standards.ieee.org/ieee/754/6210/ — floating-point representation, rounding and exceptional values.
2. W3C, WebAssembly Core Specification, https://www.w3.org/TR/wasm-core/ — portable numeric execution semantics and IEEE-754 relationship.
3. NIST, Digital Library of Mathematical Functions, https://dlmf.nist.gov/ — numerical methods, special functions and mathematical reference data.
4. N. Trefethen and D. Bau, Numerical Linear Algebra, SIAM, https://doi.org/10.1137/1.9781611977165 — numerical stability and error analysis.
5. E. Hairer, S. P. Nørsett and G. Wanner, Solving Ordinary Differential Equations I: Nonstiff Problems, Springer, https://doi.org/10.1007/978-3-540-78862-1 — numerical integration and ODE method analysis.


6. J. R. Shewchuk, *Adaptive Precision Floating-Point Arithmetic and Fast Robust Geometric Predicates*, Discrete & Computational Geometry 18 (1997), https://doi.org/10.1007/PL00009321 — adaptive exact predicates for robust computational geometry.
7. R. Piessens, E. de Doncker-Kapenga, C. W. Überhuber and D. K. Kahaner, *QUADPACK: A Subroutine Package for Automatic Integration*, Springer (1983), https://doi.org/10.1007/978-3-642-61786-7 — adaptive quadrature strategy and error estimation.
8. N. J. Higham, *Accuracy and Stability of Numerical Algorithms*, 2nd ed., SIAM (2002), https://nhigham.com/accuracy-and-stability-of-numerical-algorithms/ — conditioning, backward error and stability analysis.

## Explicit non-claims / next gates

- This is not symbolic differentiation, exact integration, interval arithmetic or a certified proof system.
- No complete ODE/PDE solver, FFT, statistics, graph, optimization or special-function suite is claimed.
- No .mg source-level API, Typed IR operation, MBIN2 opcode, WASM export or Kotlin adapter is claimed.
- Before cross-backend support, define one versioned numeric ABI and run identical valid/invalid fixtures through the reference evaluator, MBIN2, WASM, C99 and Kotlin.
- Before deterministic simulation uses transcendental or adaptive numerical operations, define reproducibility semantics, iteration scheduling and fixed-point alternatives.
