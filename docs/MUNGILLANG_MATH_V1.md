# Mungil Math Reference Library

**Status:** bounded host-side TypeScript reference library plus separate, partial portable C99 library slices. The mathematical APIs are **not yet exposed as a general stable Mungil source intrinsic set or as a cross-backend math ABI**.

**Document boundary:** this file records the host-reference API and its observable numerical behavior. The evidence-backed maturity matrix belongs to the [Math M0 API Inventory](MUNGILLANG_MATH_M0_API_INVENTORY.md); the proposed language/aggregate ABI and complete discipline roadmap belong to the [Math ABI v2 Plan](MUNGILLANG_MATH_ABI_V2_PLAN.md). Detailed C99 algorithm, limit and test contracts belong to [Portable Numerics](MUNGILLANG_NUMERICS_V1.md), [Portable Linear Algebra](MUNGILLANG_LINEAR_ALGEBRA_V1.md) and [Portable Number Theory](MUNGILLANG_NUMBER_THEORY_V1.md).

Sources:
- TypeScript: `src/engine/mungilStdMath.ts`
- TypeScript tests: `src/engine/mungilStdMath.test.ts`
- Portable C99 numerics: `portable-core/src/numerics.c`, `portable-core/src/ode_rk4.c`
- C99 API: `portable-core/include/mungil/numerics.h`
- C99 tests: `portable-core/tests/test_numerics.c`
- Shared numerical vectors: `portable-core/tests/numerics_conformance_v1.json`

## Implemented reference slices

### Scalar foundations and trigonometry
- Finite-safe degree/radian conversion, angle wrapping, interpolation, clamping and smoothstep.
- Radian-based `sin`, `cos`, `tan`, inverse trigonometric functions and two-argument `atan2`.
- Real hyperbolic and inverse-hyperbolic functions with domain/overflow rejection.
- Constants `MUNGIL_PI`, `MUNGIL_TAU` and `MUNGIL_EPSILON`.

### Vectors, quaternions and matrices
- Immutable `Vec2`, `Vec3` and `Quat` value objects; add/subtract/scale/dot/cross/length/distance/normalize.
- Right-handed quaternion construction, normalization, multiplication, axis-angle rotation, vector rotation and spherical interpolation.
- Column-major 4x4 matrices: identity, translation, scale, Z rotation, multiplication, point transformation and inverse.
- Right-handed perspective/orthographic projection and look-at camera matrices.
- Matrix validation scans the fixed 16-element storage directly; it does not materialize an intermediate JavaScript array.

### Robust 2D orientation
- `orient2DSign` returns the exact sign for finite IEEE-754 binary64 coordinates: positive for counter-clockwise, negative for clockwise and zero for exactly collinear points.
- A floating-point error filter handles clearly separated cases. Near-collinear, underflowed and overflowed determinants use an exact dyadic-integer fallback built from the original coordinate bit patterns; no epsilon changes the classification.
- The fallback uses JavaScript `BigInt` only when needed. If BigInt is unavailable and the fast filter cannot certify the sign, the function returns `null` rather than an uncertain answer.
- This is a host-side TypeScript predicate only. It is not yet a Mungil source intrinsic, Typed IR operation, MBIN2 opcode, WASM export, C99 API or Kotlin adapter. It does not yet replace the legacy floating-point `signedTriangleArea2`/segment-intersection helpers.
- Regression coverage includes near-collinear, exact-collinear, subnormal and overflowing determinants plus 512 seeded integer triples checked against an independent BigInt determinant oracle, with B/C swap, cyclic permutation, translation and positive-scaling invariants. Exact-head CI is still required before treating this as accepted conformance evidence.

### 2D geometry
- Segment intersection with unique finite intersection parameters; parallel/collinear cases return `null`.
- AABB construction, point containment, AABB overlap, closest point on segment and signed triangle area.
- `signedTriangleArea2` is a floating-point determinant, **not** an exact robust orientation predicate. The segment routine uses floating-point tolerances; it is not a certified computational-geometry kernel.

### Numerical calculus and ODE
- `derivativeCentral`: central finite difference, exactly two callback evaluations.
- `integrateSimpson`: composite Simpson 1/3 with an even step count from 2 through 4096.
- `integrateAdaptiveSimpson`: bounded adaptive Simpson quadrature using an explicit stack, sample reuse and compensated summation. Default evaluation budget 4096; hard maximum 16,384; depth ceiling 20.
- `bisectRoot`: finite sign-changing bracket, at most 128 midpoint iterations plus endpoint evaluations.
- `integrateRk4`: classical fixed-step fourth-order Runge–Kutta for first-order non-stiff systems, at most 32 state dimensions and 4096 steps (four derivative evaluations per step).

These routines are numerical approximations, not symbolic calculus, formal proof, interval arithmetic or exact arithmetic. Adaptive Simpson error estimates are estimators, not rigorous proof bounds. RK4 is neither adaptive nor a stiff-system solver; callers must select a stable step size.

## Numeric and failure policy

- All public numeric inputs, callback samples and intermediate results must be finite.
- Radians are used internally; inverse trigonometric results are radians.
- Near-zero vector normalization, singular matrices, invalid domains, malformed callbacks, non-finite intermediates and exceeded work budgets fail closed.
- Most TypeScript functions return `null` for invalid numerical input. The asset/runtime-facing planner and constructors may throw typed errors where that API is explicitly documented.
- Callback exceptions are caught by numerical integration routines; callbacks should be deterministic and side-effect-free.
- IEEE-754 results are not promised to be bit-identical across CPU architectures, compilers or runtimes. Do not use arbitrary floating-point math as a deterministic lockstep guarantee without a separate numeric profile.

## Resource profile

| Operation | Bound |
|---|---:|
| Composite Simpson | 2–4096 even steps |
| Adaptive Simpson | 4096 default evaluations; 16,384 hard maximum; depth 20 |
| Bisection | 128 midpoint iterations maximum |
| RK4 ODE | 32 state dimensions; 4096 steps; 16,384 derivative evaluations |
| Mat4 operations | Fixed-size 16-element storage |

The C99 adaptive quadrature, bisection and RK4 implementations use bounded stack storage, no heap allocation, no recursion and no global mutable numerical state. RK4 is isolated in `portable-core/src/ode_rk4.c`, a separate static-archive object. The TypeScript reference creates typed-array scratch storage and frozen result objects; it is **not** a zero-allocation VM intrinsic implementation.

## Backend and language support matrix

| Surface | Current support |
|---|---|
| Host TypeScript reference | Vectors, quaternions, Mat4, camera transforms, 2D geometry, trig/hyperbolic, finite differences, Simpson/adaptive Simpson, bisection and RK4 |
| Portable C99 library | Adaptive Simpson, bisection and bounded RK4 |
| Mungil `.mg` source API | Not implemented |
| Typed IR math/vector/matrix operations | Not implemented |
| MBIN2 v2 math opcodes | Not implemented |
| WASM math exports / host ABI | Not implemented |
| Kotlin/Android numeric adapter | Not implemented |
| Native ARM64/ARMv7 compiler or JIT | Not implemented |

The existing Mungil language value types remain `i32`, `q8`, `bool` and `void`. This math library does not silently widen that type system, change MBIN2 v2, alter legacy 16-bit bytecode or add an arbitrary native-code execution path. The C99 numerical routines do not imply TypeScript/C99/WASM/Kotlin parity.

## Conformance gates before language integration

1. Specify versioned scalar, vector, quaternion and matrix representations, including overflow, rounding, NaN, signed-zero and evaluation-order rules.
2. Add typed IR operations and verifier rules without changing existing language/bytecode contracts.
3. Define the numeric calling convention and ownership/lifetime rules for arrays and callbacks.
4. Add shared golden vectors for valid, boundary and invalid cases; run differential tests against the reference evaluator, MBIN2, WASM, C99 and Kotlin where each backend supports the operation.
5. Fuzz parsers, typed IR verification, numeric input bounds and binary decoding; run native sanitizers for C99.
6. Benchmark cycles, allocations, stack use, binary growth and energy/thermal behavior on ARMv7 and ARM64 low-end devices.
7. Only mark an operation as a language intrinsic or a supported backend feature after its implementation and conformance job are present.

## Research references and how they inform this implementation

1. J. C. Butcher, “Coefficients for the Study of Runge-Kutta Integration Processes,” *Journal of the Australian Mathematical Society* 3(2), 185–201 (1963), [DOI 10.1017/S1446788700027932](https://doi.org/10.1017/S1446788700027932). Foundational Runge–Kutta analysis and order conditions; informs the RK4 method boundary.
2. E. Hairer, S. P. Nørsett and G. Wanner, *Solving Ordinary Differential Equations I: Nonstiff Problems*, Springer, [DOI 10.1007/978-3-540-78862-1](https://doi.org/10.1007/978-3-540-78862-1). Numerical integration, stability and non-stiff ODE method selection.
3. R. Piessens, E. de Doncker-Kapenga, C. W. Überhuber and D. K. Kahaner, *QUADPACK: A Subroutine Package for Automatic Integration*, Springer (1983), [DOI 10.1007/978-3-642-61786-7](https://doi.org/10.1007/978-3-642-61786-7). Adaptive quadrature, interval subdivision and error estimation.
4. N. J. Higham, *Accuracy and Stability of Numerical Algorithms*, 2nd ed., SIAM (2002), [author reference page](https://nhigham.com/accuracy-and-stability-of-numerical-algorithms/). Conditioning, backward error, rounding and numerical stability.
5. J. R. Shewchuk, “Adaptive Precision Floating-Point Arithmetic and Fast Robust Geometric Predicates,” *Discrete & Computational Geometry* 18, 305–363 (1997), [DOI 10.1007/PL00009321](https://doi.org/10.1007/PL00009321). A reference for a future robust orientation/incircle predicate layer; the current 2D determinant is not equivalent.
6. IEEE, *IEEE Standard for Floating-Point Arithmetic (IEEE 754-2019)*, [standard landing page](https://standards.ieee.org/ieee/754/6210/). Floating-point representation, rounding and exceptional values.
7. W3C, [WebAssembly Core Specification](https://www.w3.org/TR/wasm-core/). Portable execution and numeric semantics; future WASM support must use an explicit versioned ABI.
8. NIST, [Digital Library of Mathematical Functions](https://dlmf.nist.gov/). Authoritative definitions and identities for future special-function work.

These sources guide method choice and correctness review; citing a source does not mean its entire subject area has been implemented.
