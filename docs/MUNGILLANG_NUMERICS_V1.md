# Mungil Portable Numerics v1

**Status:** implemented optional C99 library slice; not yet exposed as a `.mg` intrinsic, Typed IR operation, MBIN2 opcode or WASM Host ABI operation.

Sources:
- Adaptive quadrature and bisection: `portable-core/src/numerics.c`
- RK4: `portable-core/src/ode_rk4.c`
- Header: `portable-core/include/mungil/numerics.h`
- Tests: `portable-core/tests/test_numerics.c`
- Shared golden vectors: `portable-core/tests/numerics_conformance_v1.json`

## Scope

This module supplies three bounded numerical primitives without heap allocation, recursion, global state or third-party dependencies:

- Adaptive Simpson 1/3 quadrature with a fixed-capacity DFS stack, sample reuse, caller-controlled absolute/relative tolerances, evaluation ceiling and depth ceiling.
- Bisection root finding with a finite sign-changing bracket, explicit x/f tolerances and a hard iteration ceiling.
- Fixed-step classical fourth-order Runge–Kutta for small first-order systems, using a fixed 32-dimensional scratch workspace.

The public quadrature result reports value, estimated absolute error, callback evaluations and accepted intervals. RK4 reports final time, accepted steps and derivative evaluations. Output structures and output state buffers are committed only after successful completion. Invalid inputs, non-finite samples, malformed/incomplete callback outputs, unrepresentable subdivisions and budget exhaustion return an error; no partial numerical result is returned as success.

## Limits and memory

- Maximum quadrature evaluations: 4096 by default; hard maximum 16,384.
- Maximum quadrature depth: 20.
- Maximum root iterations: 128.
- RK4 state dimension: 32; maximum steps: 4096; derivative evaluations: at most 16,384.
- Quadrature stack: 21 fixed frames on the caller's stack.
- RK4 scratch: six vectors of 32 doubles (1,536 bytes), on the stack.
- No recursion, heap allocations or global mutable numeric state.
- The callback must be deterministic and side-effect-free when reproducible results are required.

The static library is modular. Applications that do not reference these functions do not pull their object code from a conventional static archive. RK4 has its own object file. WASM export lists remain unchanged until a versioned host ABI and `.mg` lowering are implemented.

## Numerical semantics

Adaptive Simpson compares two half-interval estimates with the whole-interval estimate, uses `abs(delta)/15` as its local error estimator, and applies Richardson correction to accepted intervals. Accepted contributions and error estimates use compensated summation. The estimate is not a rigorous proof bound; discontinuities, singularities and highly oscillatory functions require domain analysis and potentially a different integrator.

Bisection requires a valid finite sign-changing bracket (or a root at an endpoint). It does not assume differentiability and is robust but linearly convergent. It returns capacity exhaustion instead of silently claiming convergence.

RK4 integrates a first-order state system with four callback evaluations per fixed step. It supports reverse-time integration and commits output state only after all stages succeed. It rejects non-finite inputs/intermediates, incomplete derivative vectors, callback failures and unrepresentable time subdivisions. It is a non-stiff fixed-step method: there is no adaptive local-error controller or stiffness detection, so callers must choose a stable step size.

## Verification

The dedicated C test target covers:
- Polynomial quadrature, reversed bounds and zero-width intervals.
- Evaluation/depth budget fail-closed behavior and non-finite callback sample rejection.
- Cubic root convergence, invalid brackets, iteration exhaustion and output preservation on failure.
- RK4 exponential growth, harmonic oscillator, reverse time and zero-duration identity.
- Malformed/incomplete callbacks, invalid dimensions, non-finite derivatives and unrepresentable time subdivisions.
- Output state/result preservation on C API errors.

Build using the existing portable-core CMake configuration:

```sh
cmake -S portable-core -B build/portable -DMUNGIL_BUILD_TESTS=ON
cmake --build build/portable --config Release
ctest --test-dir build/portable --output-on-failure
```

## Research and standards references

1. J. C. Butcher, “Coefficients for the Study of Runge-Kutta Integration Processes,” *Journal of the Australian Mathematical Society* 3(2), 185–201 (1963), [DOI 10.1017/S1446788700027932](https://doi.org/10.1017/S1446788700027932).
2. E. Hairer, S. P. Nørsett and G. Wanner, *Solving Ordinary Differential Equations I: Nonstiff Problems*, Springer, [DOI 10.1007/978-3-540-78862-1](https://doi.org/10.1007/978-3-540-78862-1).
3. R. Piessens et al., *QUADPACK: A Subroutine Package for Automatic Integration*, Springer (1983), [DOI 10.1007/978-3-642-61786-7](https://doi.org/10.1007/978-3-642-61786-7).
4. N. J. Higham, *Accuracy and Stability of Numerical Algorithms*, 2nd ed., SIAM (2002), [author reference page](https://nhigham.com/accuracy-and-stability-of-numerical-algorithms/).
5. J. R. Shewchuk, “Adaptive Precision Floating-Point Arithmetic and Fast Robust Geometric Predicates,” *Discrete & Computational Geometry* 18 (1997), [DOI 10.1007/PL00009321](https://doi.org/10.1007/PL00009321).
6. IEEE, *IEEE Standard for Floating-Point Arithmetic (IEEE 754-2019)*, [standard landing page](https://standards.ieee.org/ieee/754/6210/).
7. W3C, [WebAssembly Core Specification](https://www.w3.org/TR/wasm-core/).
8. NIST, [Digital Library of Mathematical Functions](https://dlmf.nist.gov/).

## Explicit non-claims and next gates

- This is not symbolic differentiation, exact integration, interval arithmetic or a certified proof system.
- No adaptive/stiff ODE integrator, dense output, event detection, PDE solver, FFT, statistics, graph, optimization or complete special-function suite is claimed.
- No `.mg` source-level API, Typed IR operation, MBIN2 opcode, WASM export or Kotlin adapter is claimed.
- Before cross-backend support, define one versioned numeric ABI and run identical valid/invalid fixtures through the reference evaluator, MBIN2, WASM, C99 and Kotlin.
- Before deterministic simulation uses transcendental or adaptive numerical operations, define reproducibility semantics, iteration scheduling and fixed-point/quantized alternatives.
