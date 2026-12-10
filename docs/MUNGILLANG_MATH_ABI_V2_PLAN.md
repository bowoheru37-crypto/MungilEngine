# Mungil Math ABI v2 — Design and Conformance Gates

**Status:** proposed contract; not an implementation or support claim.
**Parent:** [Issue #265](https://github.com/bowoheru37-crypto/MungilEngine/issues/265)
**Related:** [Canonical engine contracts #113](https://github.com/bowoheru37-crypto/MungilEngine/issues/113)
**Baseline:** `main` at `0dfcfe5654bd816056de2e23221f3d707fb6db7a`

This document closes an architecture ambiguity before introducing new numeric types or backend instructions. It deliberately does not change `mungil-semantics-v1`, MBIN2 v2, the WASM Host ABI v1, or the scalar C99 ABI v1.

## 1. Current implementation boundary

The following are distinct maturity levels and must not be conflated:

- **Language scalar core:** `.mg` supports the existing `i32`, `q8`, `bool`, and `void` Typed IR v1 types and existing scalar intrinsics.
- **Host math reference:** `src/engine/mungilStdMath.ts` contains TypeScript-only vector, matrix, quaternion, geometry, trigonometry, hyperbolic and bounded numerical-calculus helpers.
- **Portable scalar targets:** MBIN2, WAT/WASM and C99 support documented scalar subsets. They do not currently implement the complete host math module.
- **Android:** Kotlin runtime/backend compatibility must be established by shared fixtures and Android CI/device evidence; source-level similarity is not parity.

A feature is not language-supported until it is callable from source, type-checked, verified, bounded, and tested on every backend explicitly listed as supported.

## 2. Compatibility invariants

1. Preserve `mungil-semantics-v1` exactly. Existing integer overflow, Q8.8 rounding, signed division, remainder, evaluation order and eager boolean behavior are frozen.
2. Preserve legacy 16-bit bytecode, MBIN2 v2 wire layout, Mungil WASM Host ABI v1 and C99 ABI v1. No reinterpretation or silent migration.
3. Add numeric behavior only under a separately versioned math contract and Typed IR contract. Version changes require golden fixtures and migration rules.
4. Keep one frontend, AST, semantic checker, Typed IR owner, verifier and reference evaluator.
5. Keep floating-point analysis separate from deterministic simulation. Do not promise cross-CPU bit identity for transcendental functions without a specified deterministic algorithm.
6. No implicit heap, filesystem, network, GPU, native pointer, reflection or device access. Math operations are pure and bounded.
7. Every operation defines argument/result types, units, precision, rounding, overflow, invalid-input behavior, determinism class and worst-case work.
8. Optional domain modules must be tree-shakeable/link-on-use; the minimal compiler/runtime must not acquire the full mathematics catalogue.

## 3. Proposed numeric profiles

These are design targets; implementation must be selected only after measuring portability, binary growth and performance.

| Profile | Purpose | Required semantics |
|---|---|---|
| `i32` | Existing scalar integer execution | Preserve v1 wraparound and traps exactly |
| `q8` | Existing compact fixed-point | Preserve existing Q8.8 conversion and arithmetic exactly |
| `fixed<N,F>` | Future deterministic simulation | Explicit width, fractional bits, rounding, saturation/wrap and overflow traps |
| `f32` | Compact graphics/engineering values | IEEE-754 binary32, finite policy, signed-zero and subnormal policy |
| `f64` | Analysis and numerical methods | IEEE-754 binary64, finite policy and explicit approximation tolerances |

No profile may be inferred from a literal or silently coerced. Unit/dimension metadata must be explicit and checked; angle arguments use radians unless a function name explicitly states another unit.

## 4. Typed value families

Introduce types incrementally, only after verifier and backend representations are agreed:

- Scalars: integer, fixed-point and floating-point profiles.
- Vectors: `Vec2`, `Vec3`, `Vec4`.
- Matrices: `Mat2`, `Mat3`, `Mat4`, with explicit row/column storage and multiplication conventions.
- Rotations: normalized quaternion and explicitly defined angle-axis forms.
- Geometry: points, directions, lines, rays, segments, planes, circles, spheres, AABBs, OBBs, triangles, polygons, meshes and curves.
- Units: dimensioned scalar quantities with explicit conversion and incompatibility diagnostics.

Aggregate layout, alignment, calling convention, serialization and ownership must be identical in the canonical ABI before backend lowering begins. No host object pointer may cross the VM boundary.

## 5. Mathematics module catalogue and maturity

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

## 6. Backend conformance matrix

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

## 7. Numerical and security requirements

- Reject malformed types, wrong dimensions, non-finite values where disallowed, invalid units and out-of-range indices.
- Guard every allocation and iteration with caller-visible limits. No unbounded recursion, adaptive queue, mesh traversal or solver loop.
- Numerical solvers expose tolerance, iteration/evaluation ceiling, convergence status and error estimate. Budget exhaustion must not return a success-shaped partial result.
- Geometry predicates distinguish approximate floating-point tests from exact/robust predicates.
- Matrix inversion and decompositions report singular/ill-conditioned inputs instead of manufacturing values.
- Trigonometric domain rules, angle wrapping and branch cuts are documented and tested.
- FFT, graph, topology, optimization and PDE routines define maximum input sizes and memory/work budgets.
- Cryptographic primitives must use vetted implementations and constant-time properties where required; educational arithmetic is not a production cryptography API.
- Deterministic simulation must not call host-dependent random sources or unconstrained floating-point transcendental implementations.

## 8. Dependency-ordered implementation plan

### M0 — Inventory and freeze
- Inventory every exported host math function, source intrinsic, Typed IR operation, MBIN2 opcode, WASM lowering, C99 lowering, Kotlin counterpart and test.
- Tag each item `EXISTS`, `PARTIAL`, `MISSING`, `BLOCKED` or `NEEDS_DEVICE_EVIDENCE`.
- Record source compatibility, binary size and low-end Android baselines.
- Do not duplicate the existing TypeScript reference library.

### M1 — ABI and verifier
- Ratify numeric profiles, aggregate layout, calling convention, units, traps and version identifiers.
- Add Typed IR type/operation definitions and fail-closed verifier rules.
- Add negative fixtures before lowering any new instruction.
- Keep legacy v1 semantics and formats byte-for-byte compatible.

### M2 — Scalar math parity
- Implement and compare a deliberately small scalar set first: conversion, min/max/clamp, absolute/sign, square root, reciprocal, angle conversion and trigonometric primitives.
- Add deterministic fixed-point variants separately from approximate floating-point variants.
- Require evaluator, WASM and C99 parity before expanding the supported list; add MBIN2/Kotlin only with verified representations.

### M3 — Vector/matrix/geometry
- Add Vec2/3/4, Mat3/4, quaternion and transform operations.
- Then add bounded primitive predicates, intersections, closest-point queries, curves and spatial bounds.
- Share canonical golden fixtures across every target.

### M4 — Calculus and numerical analysis
- Add derivative, quadrature, root-finding and ODE primitives with explicit tolerances and budgets.
- Add stable linear algebra and decompositions before advanced analysis modules.
- PDE, optimization and stochastic modules remain optional packages with independent resource ceilings.

### M5 — Broader mathematics catalogue
- Add probability/statistics, combinatorics, graph algorithms, number theory, information theory and optimization as separately versioned packages.
- Advanced abstract branches are reference/algorithm packages unless a concrete executable workload justifies runtime support.
- Add CAD/physics/graphics integrations only through canonical units and geometry contracts.

### M6 — Platform and size gates
- Verify Web/WASM, C99, Kotlin and Android API 21+ separately.
- Measure minimal, scalar-math, vector, geometry and analysis artifacts.
- Enforce tree-shaking, stack/heap/fuel limits and low-end ARM performance budgets.
- Publish only evidence-backed support claims.

## 9. Required exit criteria for #265

Issue #265 remains open until:
- The inventory maps every claimed operation to a canonical owner and exact backend status.
- The versioned math ABI and Typed IR contract are implemented and verified.
- Shared fixtures pass on every backend claimed as supported.
- Invalid inputs and budget exhaustion fail closed.
- Legacy bytecode, MBIN2 v2, WASM Host ABI v1 and C99 ABI v1 compatibility tests pass.
- Android API 21+ dependency, build, install, launch and runtime gates pass.
- Binary size, memory, CPU and numerical accuracy are measured and documented.

## 10. Relationship to canonical contracts #113

Math values used by physics, transforms, scenes and simulation must reference this same versioned numeric contract. The engine envelope remains the interchange authority; math ABI types must not create a second scene/entity/simulation state owner.

The #113 completion path remains:
1. Add missing versioned input, simulation snapshot, audio/VFX event, quest, inventory and story/dialogue contracts compatibly.
2. Add relational validation and bounded event/queue ownership.
3. Define deterministic phase ordering and presentation-vs-authoritative state rules.
4. Run the same JSON/binary golden fixtures through TypeScript, Kotlin and C99/WASM adapters.
5. Verify save/load rollback and lifecycle behavior on target platforms.

This document defines dependencies and acceptance gates only. It does not close #113 or #265 and does not authorize a production support claim.
