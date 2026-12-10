# Mungil Math, Numerics and Number Theory

This is the single canonical reference for mathematical implementation, numeric semantics, portable C99 slices, optional Mungil source libraries and future math ABI work. It separates implemented code from proposals and explicitly records where backend parity is not yet proven.

## Implementation and compatibility overview

| Slice | Canonical implementation | Status and boundary |
|---|---|---|
| General Mungil math reference | `src/engine/mungilStdMath.ts` | Host-side TypeScript reference and partial portable C99 numerical library; not yet a stable `.mg` intrinsic set or cross-backend ABI. |
| Mungil i32 number theory | `stdlib/math/number_theory.mg` | Optional pure Mungil source module; Typed IR reference evaluation plus WAT/C99 lowering. Not yet executable through MBIN2 v2 because required signed division/remainder/relational lowering is incomplete. |
| Portable C99 linear algebra | `portable-core/src/linear_algebra.c` | Optional fixed-size Mat4 operations; not exposed as `.mg` intrinsics or a cross-backend ABI. |
| Portable C99 numerics | `portable-core/src/numerics.c`, `ode_rk4.c` | Optional quadrature, root-finding and ODE slices; not exposed as `.mg` intrinsics, Typed IR operations, MBIN2 opcodes or WASM Host ABI operations. |
| Portable C99 uint64 number theory | `portable-core/src/number_theory.c` | Optional unsigned 64-bit library; not a cryptographic API and not exposed as a `.mg` intrinsic or cross-backend ABI. |
| Math ABI v2 | Proposal in section 6 | Design only; no new numeric type, intrinsic, opcode or ABI is implied. |

**Compatibility rule:** implementation in one slice does not prove parity in another. Require shared golden vectors, boundary/property tests and backend-specific verification before claiming TypeScript, C99, Mungil IR, WAT, MBIN2, Android or WASM equivalence.


## Mungil Math Reference Library v1

**Status:** bounded host-side TypeScript reference library plus a partial portable C99 numerical library. The mathematical APIs are **not yet exposed as stable `.mg` intrinsics or as a cross-backend ABI**.

Sources:
- TypeScript: `src/engine/mungilStdMath.ts`
- TypeScript tests: `src/engine/mungilStdMath.test.ts`
- Portable C99 numerics: `portable-core/src/numerics.c`, `portable-core/src/ode_rk4.c`
- C99 API: `portable-core/include/mungil/numerics.h`
- C99 tests: `portable-core/tests/test_numerics.c`
- Shared numerical vectors: `portable-core/tests/numerics_conformance_v1.json`

### Implemented reference slices

#### Scalar foundations and trigonometry
- Finite-safe degree/radian conversion, angle wrapping, interpolation, clamping and smoothstep.
- Radian-based `sin`, `cos`, `tan`, inverse trigonometric functions and two-argument `atan2`.
- Real hyperbolic and inverse-hyperbolic functions with domain/overflow rejection.
- Constants `MUNGIL_PI`, `MUNGIL_TAU` and `MUNGIL_EPSILON`.

#### Vectors, quaternions and matrices
- Immutable `Vec2`, `Vec3` and `Quat` value objects; add/subtract/scale/dot/cross/length/distance/normalize.
- Right-handed quaternion construction, normalization, multiplication, axis-angle rotation, vector rotation and spherical interpolation.
- Column-major 4x4 matrices: identity, translation, scale, Z rotation, multiplication, point transformation and inverse.
- Right-handed perspective/orthographic projection and look-at camera matrices.
- Matrix validation scans the fixed 16-element storage directly; it does not materialize an intermediate JavaScript array.

#### 2D geometry
- Segment intersection with unique finite intersection parameters; parallel/collinear cases return `null`.
- AABB construction, point containment, AABB overlap, closest point on segment and signed triangle area.
- `signedTriangleArea2` is a floating-point determinant, **not** an exact robust orientation predicate. The segment routine uses floating-point tolerances; it is not a certified computational-geometry kernel.

#### Numerical calculus and ODE
- `derivativeCentral`: central finite difference, exactly two callback evaluations.
- `integrateSimpson`: composite Simpson 1/3 with an even step count from 2 through 4096.
- `integrateAdaptiveSimpson`: bounded adaptive Simpson quadrature using an explicit stack, sample reuse and compensated summation. Default evaluation budget 4096; hard maximum 16,384; depth ceiling 20.
- `bisectRoot`: finite sign-changing bracket, at most 128 midpoint iterations plus endpoint evaluations.
- `integrateRk4`: classical fixed-step fourth-order Runge–Kutta for first-order non-stiff systems, at most 32 state dimensions and 4096 steps (four derivative evaluations per step).

These routines are numerical approximations, not symbolic calculus, formal proof, interval arithmetic or exact arithmetic. Adaptive Simpson error estimates are estimators, not rigorous proof bounds. RK4 is neither adaptive nor a stiff-system solver; callers must select a stable step size.

### Numeric and failure policy

- All public numeric inputs, callback samples and intermediate results must be finite.
- Radians are used internally; inverse trigonometric results are radians.
- Near-zero vector normalization, singular matrices, invalid domains, malformed callbacks, non-finite intermediates and exceeded work budgets fail closed.
- Most TypeScript functions return `null` for invalid numerical input. The asset/runtime-facing planner and constructors may throw typed errors where that API is explicitly documented.
- Callback exceptions are caught by numerical integration routines; callbacks should be deterministic and side-effect-free.
- IEEE-754 results are not promised to be bit-identical across CPU architectures, compilers or runtimes. Do not use arbitrary floating-point math as a deterministic lockstep guarantee without a separate numeric profile.

### Resource profile

| Operation | Bound |
|---|---:|
| Composite Simpson | 2–4096 even steps |
| Adaptive Simpson | 4096 default evaluations; 16,384 hard maximum; depth 20 |
| Bisection | 128 midpoint iterations maximum |
| RK4 ODE | 32 state dimensions; 4096 steps; 16,384 derivative evaluations |
| Mat4 operations | Fixed-size 16-element storage |

The C99 adaptive quadrature, bisection and RK4 implementations use bounded stack storage, no heap allocation, no recursion and no global mutable numerical state. RK4 is isolated in `portable-core/src/ode_rk4.c`, a separate static-archive object. The TypeScript reference creates typed-array scratch storage and frozen result objects; it is **not** a zero-allocation VM intrinsic implementation.

### Backend and language support matrix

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

### Conformance gates before language integration

1. Specify versioned scalar, vector, quaternion and matrix representations, including overflow, rounding, NaN, signed-zero and evaluation-order rules.
2. Add typed IR operations and verifier rules without changing existing language/bytecode contracts.
3. Define the numeric calling convention and ownership/lifetime rules for arrays and callbacks.
4. Add shared golden vectors for valid, boundary and invalid cases; run differential tests against the reference evaluator, MBIN2, WASM, C99 and Kotlin where each backend supports the operation.
5. Fuzz parsers, typed IR verification, numeric input bounds and binary decoding; run native sanitizers for C99.
6. Benchmark cycles, allocations, stack use, binary growth and energy/thermal behavior on ARMv7 and ARM64 low-end devices.
7. Only mark an operation as a language intrinsic or a supported backend feature after its implementation and conformance job are present.

### Research references and how they inform this implementation

1. J. C. Butcher, “Coefficients for the Study of Runge-Kutta Integration Processes,” *Journal of the Australian Mathematical Society* 3(2), 185–201 (1963), [DOI 10.1017/S1446788700027932](https://doi.org/10.1017/S1446788700027932). Foundational Runge–Kutta analysis and order conditions; informs the RK4 method boundary.
2. E. Hairer, S. P. Nørsett and G. Wanner, *Solving Ordinary Differential Equations I: Nonstiff Problems*, Springer, [DOI 10.1007/978-3-540-78862-1](https://doi.org/10.1007/978-3-540-78862-1). Numerical integration, stability and non-stiff ODE method selection.
3. R. Piessens, E. de Doncker-Kapenga, C. W. Überhuber and D. K. Kahaner, *QUADPACK: A Subroutine Package for Automatic Integration*, Springer (1983), [DOI 10.1007/978-3-642-61786-7](https://doi.org/10.1007/978-3-642-61786-7). Adaptive quadrature, interval subdivision and error estimation.
4. N. J. Higham, *Accuracy and Stability of Numerical Algorithms*, 2nd ed., SIAM (2002), [author reference page](https://nhigham.com/accuracy-and-stability-of-numerical-algorithms/). Conditioning, backward error, rounding and numerical stability.
5. J. R. Shewchuk, “Adaptive Precision Floating-Point Arithmetic and Fast Robust Geometric Predicates,” *Discrete & Computational Geometry* 18, 305–363 (1997), [DOI 10.1007/PL00009321](https://doi.org/10.1007/PL00009321). A reference for a future robust orientation/incircle predicate layer; the current 2D determinant is not equivalent.
6. IEEE, *IEEE Standard for Floating-Point Arithmetic (IEEE 754-2019)*, [standard landing page](https://standards.ieee.org/ieee/754/6210/). Floating-point representation, rounding and exceptional values.
7. W3C, [WebAssembly Core Specification](https://www.w3.org/TR/wasm-core/). Portable execution and numeric semantics; future WASM support must use an explicit versioned ABI.
8. NIST, [Digital Library of Mathematical Functions](https://dlmf.nist.gov/). Authoritative definitions and identities for future special-function work.

These sources guide method choice and correctness review; citing a source does not mean its entire subject area has been implemented.

## Proposed Math ABI v2 and conformance gates

**Status:** proposed contract; not an implementation or support claim.
**Parent:** [Issue #265](https://github.com/bowoheru37-crypto/MungilEngine/issues/265)
**Related:** [Canonical engine contracts #113](https://github.com/bowoheru37-crypto/MungilEngine/issues/113)
**Baseline:** `main` at `dfc5ca8781d698c42c3682fbef2ed2e64e5b6728`

This document closes an architecture ambiguity before introducing new numeric types or backend instructions. It deliberately does not change `mungil-semantics-v1`, MBIN2 v2, the WASM Host ABI v1, or the scalar C99 ABI v1.

### 1. Current implementation boundary

The following are distinct maturity levels and must not be conflated:

- **Language scalar core:** `.mg` supports the existing `i32`, `q8`, `bool`, and `void` Typed IR v1 types and existing scalar intrinsics.
- **Host math reference:** `src/engine/mungilStdMath.ts` contains TypeScript-only vector, matrix, quaternion, geometry, trigonometry, hyperbolic and bounded numerical-calculus helpers.
- **Portable scalar targets:** MBIN2, WAT/WASM and C99 support documented scalar subsets. They do not currently implement the complete host math module.
- **Android:** Kotlin runtime/backend compatibility must be established by shared fixtures and Android CI/device evidence; source-level similarity is not parity.

A feature is not language-supported until it is callable from source, type-checked, verified, bounded, and tested on every backend explicitly listed as supported.

### 2. Compatibility invariants

1. Preserve `mungil-semantics-v1` exactly. Existing integer overflow, Q8.8 rounding, signed division, remainder, evaluation order and eager boolean behavior are frozen.
2. Preserve legacy 16-bit bytecode, MBIN2 v2 wire layout, Mungil WASM Host ABI v1 and C99 ABI v1. No reinterpretation or silent migration.
3. Add numeric behavior only under a separately versioned math contract and Typed IR contract. Version changes require golden fixtures and migration rules.
4. Keep one frontend, AST, semantic checker, Typed IR owner, verifier and reference evaluator.
5. Keep floating-point analysis separate from deterministic simulation. Do not promise cross-CPU bit identity for transcendental functions without a specified deterministic algorithm.
6. No implicit heap, filesystem, network, GPU, native pointer, reflection or device access. Math operations are pure and bounded.
7. Every operation defines argument/result types, units, precision, rounding, overflow, invalid-input behavior, determinism class and worst-case work.
8. Optional domain modules must be tree-shakeable/link-on-use; the minimal compiler/runtime must not acquire the full mathematics catalogue.

### 3. Proposed numeric profiles

These are design targets; implementation must be selected only after measuring portability, binary growth and performance.

| Profile | Purpose | Required semantics |
|---|---|---|
| `i32` | Existing scalar integer execution | Preserve v1 wraparound and traps exactly |
| `q8` | Existing compact fixed-point | Preserve existing Q8.8 conversion and arithmetic exactly |
| `fixed<N,F>` | Future deterministic simulation | Explicit width, fractional bits, rounding, saturation/wrap and overflow traps |
| `f32` | Compact graphics/engineering values | IEEE-754 binary32, finite policy, signed-zero and subnormal policy |
| `f64` | Analysis and numerical methods | IEEE-754 binary64, finite policy and explicit approximation tolerances |

No profile may be inferred from a literal or silently coerced. Unit/dimension metadata must be explicit and checked; angle arguments use radians unless a function name explicitly states another unit.

### 4. Typed value families

Introduce types incrementally, only after verifier and backend representations are agreed:

- Scalars: integer, fixed-point and floating-point profiles.
- Vectors: `Vec2`, `Vec3`, `Vec4`.
- Matrices: `Mat2`, `Mat3`, `Mat4`, with explicit row/column storage and multiplication conventions.
- Rotations: normalized quaternion and explicitly defined angle-axis forms.
- Geometry: points, directions, lines, rays, segments, planes, circles, spheres, AABBs, OBBs, triangles, polygons, meshes and curves.
- Units: dimensioned scalar quantities with explicit conversion and incompatibility diagnostics.

Aggregate layout, alignment, calling convention, serialization and ownership must be identical in the canonical ABI before backend lowering begins. No host object pointer may cross the VM boundary.

### 5. Mathematics module catalogue and maturity

The following modules are independent optional packages over shared numeric primitives. This is a scope catalogue, not a claim of completion.

| Domain | Required modules |
|---|---|
| Foundations | arithmetic, number theory, logic, sets, relations, functions, combinatorics |
| Algebra | elementary, linear, abstract, commutative, homological, representation and category theory |
| Geometry | Euclidean, analytic, differential, algebraic, non-Euclidean, projective, fractal, discrete and computational geometry |
| Topology | general, algebraic and differential topology; manifolds, knots, homology and homotopy |
| Analysis | calculus, real/complex/functional analysis, measure, harmonic analysis and approximation |
| Numerical methods | stable linear algebra, interpolation, quadrature, root finding, error estimation and bounded iterative solvers |
| Differential equations | ODE, PDE, boundary/initial-value problems, stability and numerical integration |
| Dynamics | discrete/continuous systems, chaos, bifurcation and ergodic analysis |
| Probability/statistics | distributions, inference, Bayesian methods, multivariate analysis, stochastic processes and queues |
| Information | entropy, coding, compression and information theory |
| Optimization | linear, nonlinear, convex, discrete, dynamic and constrained optimization |
| Applied mathematics | finance, actuarial science, biology, epidemiology, physics, mechanics and operations research |
| Discrete/computational | graph theory, automata, formal languages, computability, complexity and coding theory |
| Cryptography | number-theoretic primitives, finite fields, elliptic curves and protocol-safe cryptographic adapters |
| Modern/interdisciplinary | arithmetic geometry, analytic number theory, network science, quantitative finance and mathematical ML |

Historical, philosophical and ethnomathematical material belongs in reference/documentation packages, not executable runtime intrinsics.

### 6. Backend conformance matrix

A backend is marked supported per operation, not per marketing label.

| Layer | Required responsibility | Acceptance evidence |
|---|---|---|
| Typed IR | Typed operations, explicit profile, units and deterministic semantics | Structural verifier and malformed-IR rejection |
| Reference evaluator | Normative executable behavior | Golden vectors and property tests |
| MBIN2 | Bounded lowering or a versioned extension | Decoder/verifier tests, gas bounds and compatibility fixtures |
| WAT/WASM | Equivalent semantics and bounded memory/fuel | WASM differential tests and import/memory preflight |
| C99 | Defined-width arithmetic and portable generated code | GCC/Clang strict builds, differential tests, ASan/UBSan |
| Kotlin/Android | Same canonical operations and failure semantics | JVM tests plus API 21 emulator/device acceptance |
| TypeScript host | Reference-only or explicitly supported host adapter | Same fixture corpus; never the sole evidence for VM support |

For each fixture, compare success/trap, return value, mutated state, emitted events and work/fuel accounting. Exact equality is required for integer/fixed-point deterministic profiles. Floating-point profiles use documented absolute/relative/ULP tolerances and separately test NaN, infinities, signed zero, subnormals and overflow.

### 7. Numerical and security requirements

- Reject malformed types, wrong dimensions, non-finite values where disallowed, invalid units and out-of-range indices.
- Guard every allocation and iteration with caller-visible limits. No unbounded recursion, adaptive queue, mesh traversal or solver loop.
- Numerical solvers expose tolerance, iteration/evaluation ceiling, convergence status and error estimate. Budget exhaustion must not return a success-shaped partial result.
- Geometry predicates distinguish approximate floating-point tests from exact/robust predicates.
- Matrix inversion and decompositions report singular/ill-conditioned inputs instead of manufacturing values.
- Trigonometric domain rules, angle wrapping and branch cuts are documented and tested.
- FFT, graph, topology, optimization and PDE routines define maximum input sizes and memory/work budgets.
- Cryptographic primitives must use vetted implementations and constant-time properties where required; educational arithmetic is not a production cryptography API.
- Deterministic simulation must not call host-dependent random sources or unconstrained floating-point transcendental implementations.

### 8. Dependency-ordered implementation plan

#### M0 — Inventory and freeze
- Inventory every exported host math function, source intrinsic, Typed IR operation, MBIN2 opcode, WASM lowering, C99 lowering, Kotlin counterpart and test.
- Tag each item `EXISTS`, `PARTIAL`, `MISSING`, `BLOCKED` or `NEEDS_DEVICE_EVIDENCE`.
- Record source compatibility, binary size and low-end Android baselines.
- Do not duplicate the existing TypeScript reference library.

#### M1 — ABI and verifier
- Ratify numeric profiles, aggregate layout, calling convention, units, traps and version identifiers.
- Add Typed IR type/operation definitions and fail-closed verifier rules.
- Add negative fixtures before lowering any new instruction.
- Keep legacy v1 semantics and formats byte-for-byte compatible.

#### M2 — Scalar math parity
- Implement and compare a deliberately small scalar set first: conversion, min/max/clamp, absolute/sign, square root, reciprocal, angle conversion and trigonometric primitives.
- Add deterministic fixed-point variants separately from approximate floating-point variants.
- Require evaluator, WASM and C99 parity before expanding the supported list; add MBIN2/Kotlin only with verified representations.

#### M3 — Vector/matrix/geometry
- Add Vec2/3/4, Mat3/4, quaternion and transform operations.
- Then add bounded primitive predicates, intersections, closest-point queries, curves and spatial bounds.
- Share canonical golden fixtures across every target.

#### M4 — Calculus and numerical analysis
- Add derivative, quadrature, root-finding and ODE primitives with explicit tolerances and budgets.
- Add stable linear algebra and decompositions before advanced analysis modules.
- PDE, optimization and stochastic modules remain optional packages with independent resource ceilings.

#### M5 — Broader mathematics catalogue
- Add probability/statistics, combinatorics, graph algorithms, number theory, information theory and optimization as separately versioned packages.
- Advanced abstract branches are reference/algorithm packages unless a concrete executable workload justifies runtime support.
- Add CAD/physics/graphics integrations only through canonical units and geometry contracts.

#### M6 — Platform and size gates
- Verify Web/WASM, C99, Kotlin and Android API 21+ separately.
- Measure minimal, scalar-math, vector, geometry and analysis artifacts.
- Enforce tree-shaking, stack/heap/fuel limits and low-end ARM performance budgets.
- Publish only evidence-backed support claims.

### 9. Required exit criteria for #265

Issue #265 remains open until:
- The inventory maps every claimed operation to a canonical owner and exact backend status.
- The versioned math ABI and Typed IR contract are implemented and verified.
- Shared fixtures pass on every backend claimed as supported.
- Invalid inputs and budget exhaustion fail closed.
- Legacy bytecode, MBIN2 v2, WASM Host ABI v1 and C99 ABI v1 compatibility tests pass.
- Android API 21+ dependency, build, install, launch and runtime gates pass.
- Binary size, memory, CPU and numerical accuracy are measured and documented.

### 10. Relationship to canonical contracts #113

Math values used by physics, transforms, scenes and simulation must reference this same versioned numeric contract. The engine envelope remains the interchange authority; math ABI types must not create a second scene/entity/simulation state owner.

The #113 completion path remains:
1. Add missing versioned input, simulation snapshot, audio/VFX event, quest, inventory and story/dialogue contracts compatibly.
2. Add relational validation and bounded event/queue ownership.
3. Define deterministic phase ordering and presentation-vs-authoritative state rules.
4. Run the same JSON/binary golden fixtures through TypeScript, Kotlin and C99/WASM adapters.
5. Verify save/load rollback and lifecycle behavior on target platforms.

This document defines dependencies and acceptance gates only. It does not close #113 or #265 and does not authorize a production support claim.

## Portable C99 linear algebra v1

**Status:** optional C99 fixed-size matrix library slice; not yet exposed as a .mg intrinsic or cross-backend ABI operation.

Source: portable-core/src/linear_algebra.c  
Header: portable-core/include/mungil/linear_algebra.h  
Tests: portable-core/tests/test_linear_algebra.c

### Implemented operations

- 4x4 determinant using pivoted elimination.
- 4x4 inverse using Gauss-Jordan elimination with scaled partial pivoting.
- Homogeneous point transformation with perspective division and scale-aware rejection of near-zero w.

### Numerical and resource policy

All inputs/intermediates must be finite. The inverse uses double intermediates over the existing float Mat4 ABI and rejects pivots below a row-scaled machine-epsilon threshold. It does not allocate, recurse or mutate inputs. Results are assembled in local storage and copied to caller outputs only on success. Singular, numerically unresolved or unrepresentable results fail closed. This is a fixed-size O(1) module with a small bounded stack footprint and no new dependencies.

Scaled partial pivoting is important: a global matrix norm can incorrectly reject well-conditioned matrices whose rows have very different scales. Tests therefore include a diagonal matrix with 1e20 and 1e-20 scales as well as singular and transform cases.

### References

1. N. J. Higham, Accuracy and Stability of Numerical Algorithms, 2nd ed., SIAM (2002): https://nhigham.com/accuracy-and-stability-of-numerical-algorithms/
2. N. Trefethen and D. Bau, Numerical Linear Algebra, SIAM: https://doi.org/10.1137/1.9781611977165
3. IEEE 754-2019: https://standards.ieee.org/ieee/754/6210/

### Boundaries

This slice does not provide general dense/sparse BLAS, eigenvalue or SVD decompositions, arbitrary dimensions, interval/error-certified linear algebra, or a `.mg` surface. Those require separately budgeted modules and shared numeric semantics. Existing math3d/Mat4 conventions remain column-major with column vectors.

## Portable C99 numerics v1

**Status:** implemented optional C99 library slice; not yet exposed as a `.mg` intrinsic, Typed IR operation, MBIN2 opcode or WASM Host ABI operation.

Sources:
- Adaptive quadrature and bisection: `portable-core/src/numerics.c`
- RK4: `portable-core/src/ode_rk4.c`
- Header: `portable-core/include/mungil/numerics.h`
- Tests: `portable-core/tests/test_numerics.c`
- Shared golden vectors: `portable-core/tests/numerics_conformance_v1.json`

### Scope

This module supplies three bounded numerical primitives without heap allocation, recursion, global state or third-party dependencies:

- Adaptive Simpson 1/3 quadrature with a fixed-capacity DFS stack, sample reuse, caller-controlled absolute/relative tolerances, evaluation ceiling and depth ceiling.
- Bisection root finding with a finite sign-changing bracket, explicit x/f tolerances and a hard iteration ceiling.
- Fixed-step classical fourth-order Runge–Kutta for small first-order systems, using a fixed 32-dimensional scratch workspace.

The public quadrature result reports value, estimated absolute error, callback evaluations and accepted intervals. RK4 reports final time, accepted steps and derivative evaluations. Output structures and output state buffers are committed only after successful completion. Invalid inputs, non-finite samples, malformed/incomplete callback outputs, unrepresentable subdivisions and budget exhaustion return an error; no partial numerical result is returned as success.

### Limits and memory

- Maximum quadrature evaluations: 4096 by default; hard maximum 16,384.
- Maximum quadrature depth: 20.
- Maximum root iterations: 128.
- RK4 state dimension: 32; maximum steps: 4096; derivative evaluations: at most 16,384.
- Quadrature stack: 21 fixed frames on the caller's stack.
- RK4 scratch: six vectors of 32 doubles (1,536 bytes), on the stack.
- No recursion, heap allocations or global mutable numeric state.
- The callback must be deterministic and side-effect-free when reproducible results are required.

The static library is modular. Applications that do not reference these functions do not pull their object code from a conventional static archive. RK4 has its own object file. WASM export lists remain unchanged until a versioned host ABI and `.mg` lowering are implemented.

### Numerical semantics

Adaptive Simpson compares two half-interval estimates with the whole-interval estimate, uses `abs(delta)/15` as its local error estimator, and applies Richardson correction to accepted intervals. Accepted contributions and error estimates use compensated summation. The estimate is not a rigorous proof bound; discontinuities, singularities and highly oscillatory functions require domain analysis and potentially a different integrator.

Bisection requires a valid finite sign-changing bracket (or a root at an endpoint). It does not assume differentiability and is robust but linearly convergent. It returns capacity exhaustion instead of silently claiming convergence.

RK4 integrates a first-order state system with four callback evaluations per fixed step. It supports reverse-time integration and commits output state only after all stages succeed. It rejects non-finite inputs/intermediates, incomplete derivative vectors, callback failures and unrepresentable time subdivisions. It is a non-stiff fixed-step method: there is no adaptive local-error controller or stiffness detection, so callers must choose a stable step size.

### Verification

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

### Research and standards references

1. J. C. Butcher, “Coefficients for the Study of Runge-Kutta Integration Processes,” *Journal of the Australian Mathematical Society* 3(2), 185–201 (1963), [DOI 10.1017/S1446788700027932](https://doi.org/10.1017/S1446788700027932).
2. E. Hairer, S. P. Nørsett and G. Wanner, *Solving Ordinary Differential Equations I: Nonstiff Problems*, Springer, [DOI 10.1007/978-3-540-78862-1](https://doi.org/10.1007/978-3-540-78862-1).
3. R. Piessens et al., *QUADPACK: A Subroutine Package for Automatic Integration*, Springer (1983), [DOI 10.1007/978-3-642-61786-7](https://doi.org/10.1007/978-3-642-61786-7).
4. N. J. Higham, *Accuracy and Stability of Numerical Algorithms*, 2nd ed., SIAM (2002), [author reference page](https://nhigham.com/accuracy-and-stability-of-numerical-algorithms/).
5. J. R. Shewchuk, “Adaptive Precision Floating-Point Arithmetic and Fast Robust Geometric Predicates,” *Discrete & Computational Geometry* 18 (1997), [DOI 10.1007/PL00009321](https://doi.org/10.1007/PL00009321).
6. IEEE, *IEEE Standard for Floating-Point Arithmetic (IEEE 754-2019)*, [standard landing page](https://standards.ieee.org/ieee/754/6210/).
7. W3C, [WebAssembly Core Specification](https://www.w3.org/TR/wasm-core/).
8. NIST, [Digital Library of Mathematical Functions](https://dlmf.nist.gov/).

### Explicit non-claims and next gates

- This is not symbolic differentiation, exact integration, interval arithmetic or a certified proof system.
- No adaptive/stiff ODE integrator, dense output, event detection, PDE solver, FFT, statistics, graph, optimization or complete special-function suite is claimed.
- No `.mg` source-level API, Typed IR operation, MBIN2 opcode, WASM export or Kotlin adapter is claimed.
- Before cross-backend support, define one versioned numeric ABI and run identical valid/invalid fixtures through the reference evaluator, MBIN2, WASM, C99 and Kotlin.
- Before deterministic simulation uses transcendental or adaptive numerical operations, define reproducibility semantics, iteration scheduling and fixed-point/quantized alternatives.

## Portable C99 uint64 number theory v1

**Status:** implemented optional C99 library slice; not a cryptographic API and not exposed as a .mg intrinsic or cross-backend ABI.

Source: `portable-core/src/number_theory.c`  
Header: `portable-core/include/mungil/number_theory.h`  
Tests: `portable-core/tests/test_number_theory.c`  
Vectors: `portable-core/tests/number_theory_conformance_v1.json`

### Operations

- Unsigned 64-bit greatest common divisor (Euclidean algorithm).
- Least common multiple with checked multiplication; output remains unchanged on overflow.
- Integer square root using division-based comparisons, avoiding overflow from squaring candidate values.
- Modular multiplication using add-and-double arithmetic without compiler-specific 128-bit integer extensions.
- Modular exponentiation by repeated squaring.
- Deterministic Miller–Rabin primality testing over the entire unsigned 64-bit domain, using the established seven-base witness set and small-prime prechecks.

### Semantics and failure behavior

- Inputs are unsigned 64-bit integers.
- A zero modulus is rejected. The modulus-one result follows ordinary modular arithmetic and is zero.
- GCD(0, 0) is zero; LCM with either operand zero is zero.
- LCM overflow returns a range error and does not overwrite the caller's output.
- Null output pointers return an argument error.
- Primality returns false for values below two.
- No heap allocation, recursion, mutable global state, external dependency or compiler-specific 128-bit extension is required.
- Runtime is bounded by the fixed 64-bit width. Modular multiplication uses at most 64 add/double rounds; modular exponentiation uses at most 64 exponent rounds; Miller–Rabin uses seven witnesses.

### Security boundary

These functions are mathematical utilities. They are **not** a production cryptographic implementation: they do not provide constant-time guarantees, key generation, secure random numbers, side-channel hardening, protocol validation or vetted cryptographic composition. Production cryptography must use an audited, fit-for-purpose implementation.

### Verification

The dedicated test target covers GCD/LCM, overflow preservation, integer-square-root boundary behavior, modular arithmetic near UINT64_MAX, modular exponentiation, a known strong pseudoprime and a large 64-bit prime. The JSON vectors are portable data fixtures for future TypeScript, Kotlin, WASM and language-level adapters; the current C tests are not yet a multi-backend differential harness.

### Build

```sh
cmake -S portable-core -B build/portable -DMUNGIL_BUILD_TESTS=ON
cmake --build build/portable --config Release
ctest --test-dir build/portable --output-on-failure
```

### References

1. R. Crandall and C. Pomerance, *Prime Numbers: A Computational Perspective*, 2nd ed., Springer, https://doi.org/10.1007/978-0-387-25282-7 — computational number theory and primality testing.
2. M. O. Rabin, *Probabilistic Algorithm for Testing Primality*, Journal of Number Theory 12 (1980), https://doi.org/10.1016/0022-314X(80)90084-0 — Miller–Rabin primality test.
3. J. Sorenson and J. Webster, *Strong Pseudoprimes to Twelve Prime Bases*, Mathematics of Computation, https://www.ams.org/journals/mcom/2015-84-292/S0025-5718-2015-02937-7/ — pseudoprime bounds and primality-test context.
4. IEEE, *IEEE Standard for Floating-Point Arithmetic* (IEEE 754-2019), https://standards.ieee.org/ieee/754/6210/ — floating-point rules relevant to mixed numeric code; this module itself uses integer arithmetic.

## Optional Mungil i32 number-theory source library v1

**Module:** `std.math.number_theory`  
**Status:** implemented as an optional, pure Mungil source module with Typed IR reference evaluation, WAT and C99 lowering coverage. The current MBIN2 v2 assembler does not lower the general signed division, remainder and relational operations used by these algorithms, so this module is not yet MBIN2-executable. It adds no new intrinsic ABI and is not loaded into minimal programs unless the caller supplies or imports this source module.

### Functions

| Function | Domain | Semantics |
|---|---|---|
| `gcd_i32(a,b)` | Nonnegative signed i32 inputs | Euclidean algorithm; `gcd(0,0)=0` |
| `isqrt_i32(n)` | Nonnegative signed i32 input | Floor square root using division-based comparisons; no potentially overflowing midpoint multiplication |
| `lcm_i32(a,b)` | Nonnegative signed i32 inputs | Overflow-checked least common multiple; returns `-1` on invalid input or overflow |
| `is_prime_bounded_i32(n)` | `0..10,000` | Exact trial-division primality test; returns `-1` outside the declared domain |
| `add_mod_i32(a,b,m)` | `m > 0`, canonical residues `0 <= a,b < m` | Overflow-safe modular addition; rejects noncanonical operands |
| `mul_mod_i32(a,b,m)` | Nonnegative signed i32 operands, `m > 0` | Add-and-double modular multiplication, bounded to at most 31 rounds |
| `pow_mod_i32(base,e,m)` | Nonnegative signed i32 base/exponent, `m > 0` | Repeated-squaring modular exponentiation, bounded to at most 31 rounds |
| `factorial_i32(n)` | `0..12` | Exact signed-i32 factorial; returns `-1` outside the range |
| `binomial_i32(n,k)` | `n >= 0`, `0 <= k <= n`, result fits signed i32 | Symmetry plus GCD cancellation before multiplication; returns `-1` for invalid or unrepresentable coefficients |

Negative inputs return `-1` as a stable domain-error sentinel. The largest valid input is `2_147_483_647`; the maximum square-root result is `46_340`.

### Portability and cost

- Pure integer Mungil code; no heap, recursion, global mutable state, new opcode, compiler intrinsic, external package or host capability.
- The compiler's existing bounded source, token, AST, IR and fuel limits apply.
- GCD uses Euclid's remainder loop. Integer square root uses binary search over `[1, 46340]`. LCM divides by GCD before multiplication and checks `reduced <= INT32_MAX / b`. The bounded primality predicate checks odd divisors only up to `n / divisor`. Modular addition uses subtraction when `a+b` could overflow; modular multiplication reduces the second operand and uses add-and-double with a modulus-1 fast path; exponentiation uses repeated squaring and returns immediately for modulus 1. Each verification group stays within the 4,096-step evaluator budget.
- Existing `i32` v1 arithmetic and MBIN2 v2 binary layout remain unchanged.
- The module is a caller-supplied source unit for the bounded Mungil project compiler. It is not a network package manager or ambient filesystem import.
- MBIN2 execution is explicitly not claimed until division, remainder and comparison lowering has its own compatibility and verifier tests.

### Conformance

The source-driven regression test covers eight independently bounded groups: GCD, integer square root, LCM, bounded primality, modular addition, modular multiplication, modular exponentiation, and factorial/binomial. Cases include zero, ordinary, coprime, maximum-i32 boundaries, invalid inputs, overflow rejection, modulus 1 and exponentiation. Each failure returns a distinct nonzero diagnostic code; complete success returns zero.

The same optimized Typed IR is checked by the reference evaluator and lowered to WAT and C99. Verification groups are executed separately under the VM's 4,096-step budget; code generation uses a synthetic aggregator so all functions are represented in both backends. This is not a claim of MBIN2 parity, 64-bit Mungil values, native C99 execution or production cryptography.


The primality operation is intentionally limited to `0..10,000`; values outside that range return `-1` rather than spending unbounded time or silently claiming general 32-bit primality coverage. The portable C99 unsigned-64-bit implementation is documented in section 5 of this consolidated reference.
