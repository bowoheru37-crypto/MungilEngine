# Mungil Math M0 — API Inventory and Gap Register

**Status:** PARTIAL inventory; documentation baseline only.  
**Parent:** [Issue #265](https://github.com/bowoheru37-crypto/MungilEngine/issues/265)  
**Scope:** source-level host reference and portable C numerical API inspected on 11 December 2026.  
**Non-goal:** this document does not claim source-language, VM, WASM, Kotlin or cross-backend support.

## 1. Maturity vocabulary

- **HOST-REFERENCE:** callable from TypeScript host code only; not automatically callable from `.mg`.
- **C-API:** callable through the portable C API; not evidence of compiler/VM integration.
- **SOURCE-PARTIAL:** optional Mungil source module with only the explicitly documented lowering coverage.
- **PROPOSED:** design or plan only.
- **MISSING:** no implementation evidence found in the inspected owners.
- **UNVERIFIED:** implementation may exist elsewhere, but this inventory has not established it.

A feature becomes **LANGUAGE-SUPPORTED** only after source typing, canonical Typed IR, verifier, runtime/backend implementation, resource limits, conformance fixtures and documented failure semantics all pass.

## 2. Existing host reference API

Owner: [`src/engine/mungilStdMath.ts`](../src/engine/mungilStdMath.ts)  
Test owner: [`src/engine/mungilStdMath.test.ts`](../src/engine/mungilStdMath.test.ts)  
Declared ABI label: `mungil-math-v1`. The module header explicitly states that it is not wired into the `.mg` compiler or bytecode ABI.

| Capability | Exported API / types | Maturity | Important contract / gap |
|---|---|---|---|
| Constants and scalar helpers | `MUNGIL_PI`, `MUNGIL_TAU`, `MUNGIL_EPSILON`, `lerp`, `clamp`, `smoothstep` | HOST-REFERENCE | Finite input/output checks; no source intrinsic contract. |
| 2D vectors | `Vec2`, `vec2`, `addVec2`, `subVec2`, `scaleVec2`, `dotVec2`, `lengthVec2`, `normalizeVec2` | HOST-REFERENCE | Immutable object values; normalization has explicit epsilon. |
| 3D vectors | `Vec3`, `vec3`, `addVec3`, `subVec3`, `scaleVec3`, `dotVec3`, `crossVec3`, `lengthVec3`, `normalizeVec3`, `distanceVec3` | HOST-REFERENCE | Right-handed cross product; immutable values; no Vec4 or canonical VM aggregate layout. |
| Angles and elementary trig | `degToRad`, `radToDeg`, `wrapRadians`, `sinRadians`, `cosRadians`, `tanRadians`, `asinRadians`, `acosRadians`, `atanRadians`, `atan2Radians` | HOST-REFERENCE | Radians are the primary convention; degree conversion is explicit. Domain/branch behavior needs source-level contract. |
| Hyperbolic functions | `sinh`, `cosh`, `tanh`, `asinh`, `acosh`, `atanh` | HOST-REFERENCE | Host Math behavior wrapped by finite-safe results; no cross-platform bitwise determinism claim. |
| 4x4 transforms | `Mat4`, `identityMat4`, `translationMat4`, `scalingMat4`, `rotationZMat4`, `multiplyMat4`, `transformPointMat4`, `inverseMat4` | HOST-REFERENCE | Float64Array; column-major storage, column vectors, right-handed space. Inversion rejects singular/unsafe pivots. |
| Quaternion rotation | `Quat`, `quat`, `normalizeQuat`, `multiplyQuat`, `quatFromAxisAngle`, `rotateVec3ByQuat`, `slerpQuat` | HOST-REFERENCE | Normalization and interpolation helpers; canonical ABI representation absent. |
| Camera/projection | `perspectiveMat4`, `orthographicMat4`, `lookAtMat4` | HOST-REFERENCE | Documented right-handed OpenGL convention in tests; not a renderer/GL backend. |
| 2D geometry | `SegmentIntersection2`, `intersectSegments2`, `Aabb2`, `aabb2`, `containsPointAabb2`, `intersectAabb2`, `closestPointOnSegment2`, `signedTriangleArea2` | HOST-REFERENCE | Floating-point predicates are approximate; collinear/degenerate policy must be formalized before language ABI adoption. |
| Derivatives and fixed quadrature | `NumericResult`, `derivativeCentral`, `integrateSimpson` | HOST-REFERENCE | Bounded evaluations; callback execution and tolerance semantics are host-side. |
| Adaptive quadrature | `AdaptiveNumericResult`, `integrateAdaptiveSimpson`, `MAX_ADAPTIVE_INTEGRATION_EVALUATIONS` | HOST-REFERENCE | Bounded work; reported error is an estimate, not a rigorous mathematical bound. |
| Root finding | `RootResult`, `bisectRoot` | HOST-REFERENCE | Bounded bisection; invalid bracket/budget returns null. |
| ODE integration | `OdeResult`, `NumericStateView`, `integrateRk4`, `MAX_ODE_DIMENSION`, `MAX_ODE_STEPS` | HOST-REFERENCE | Fixed-step RK4; document as non-stiff solver only. |
| Basic dynamics | `stepSpringDamper1D`, `stepSpringDamperVec2` and result types | HOST-REFERENCE | Narrow spring-damper helpers; not a general deterministic physics engine. |
| Swept collision | `sweptCircleToi`, `SweptCircleToiResult` | HOST-REFERENCE | Circle time-of-impact helper; edge cases and scale-aware tolerances need dedicated adversarial fixtures. |
| Elastic collision | `resolveElasticCollision2D`, `ElasticCollisionBody2D`, `ElasticCollisionResolution` | HOST-REFERENCE | 2D helper only; not full rigid-body constraints/contact solver. |

The test file contains host regression cases for vector/matrix conventions, finite-value rejection, quaternion rotation, projection/look-at, segment/AABB geometry, root finding, fixed/adaptive Simpson and RK4-related routines. These tests prove host-reference behavior only.

## 3. Portable C numerical API

Owners:
- [`portable-core/include/mungil/numerics.h`](../portable-core/include/mungil/numerics.h)
- `portable-core/src/numerics.c`
- `portable-core/src/ode_rk4.c`
- `portable-core/tests/test_numerics.c`

| Capability | Public API | Maturity | Declared limits / semantics |
|---|---|---|---|
| Adaptive Simpson quadrature | `mungil_integrate_adaptive_simpson`, `MungilNumericResult` | C-API | Max 4,096 evaluations, depth 20; allocation-free bounded DFS; capacity error instead of partial success; error estimate is not a proof bound. |
| Bisection root finding | `mungil_bisect_root` | C-API | Max 128 iterations; finite bracket and sign-change/endpoint-root requirements; bounded callback evaluations. |
| Fixed-step RK4 | `mungil_ode_integrate_rk4`, `MungilOdeResult` | C-API | Max dimension 32 and 4,096 steps; allocation-free; explicitly intended for non-stiff first-order systems. |

The C tests cover success paths, reverse/zero intervals, invalid brackets, capacity exhaustion, non-finite/incomplete derivatives, invalid dimensions/step counts and output-preservation on failure. This is not proof of C/TypeScript/VM parity until the same canonical fixture corpus is executed by each target.

## 4. Mungil source module and ABI plan

| Asset | Maturity | Established behavior | Explicit limitation |
|---|---|---|---|
| `docs/MUNGILLANG_MATH_STDLIB_V1.md` and its optional source/test assets | SOURCE-PARTIAL | `std.math.number_theory`: `gcd_i32`, `isqrt_i32`, `lcm_i32`, bounded `is_prime_bounded_i32`; Typed IR reference evaluation and WAT/C99 lowering documented. | MBIN2 v2 execution is not claimed because general signed division, remainder and relational lowering required by the algorithms are missing. |
| `docs/MUNGILLANG_MATH_ABI_V2_PLAN.md` | PROPOSED | Defines compatibility invariants, numeric profiles, aggregate type families, backend matrix and safety requirements. | Proposal only; not an implemented ABI or language feature. |

## 5. High-priority missing or unverified capability areas

| Area | Current status from inspected evidence | Next concrete deliverable |
|---|---|---|
| Source-callable scalar math | MISSING / UNVERIFIED | Versioned source declarations and typed scalar intrinsics with explicit domain/error semantics. |
| Canonical aggregate ABI | MISSING | Specify layout, alignment, ownership, argument/return convention and serialization for Vec/Mat/Quat before backend work. |
| MBIN2 math coverage | PARTIAL | Add only versioned operations; verifier, decoder, fuel and compatibility fixtures required. Do not alter MBIN2 v2 layouts silently. |
| WASM and C99 parity | PARTIAL | Shared fixtures per operation, explicit floating-point tolerances and compiler matrix. |
| Kotlin/Android numeric adapter | UNVERIFIED | Confirm canonical owner, API 21-compatible implementation and JVM/device conformance. |
| Vec4, Mat2/Mat3 and general linear algebra | MISSING in inspected host export list | Define typed shapes, stable solve/decomposition APIs and singular/ill-conditioned failure semantics. |
| Robust computational geometry | MISSING | Exact/adaptive orientation and intersection predicates with adversarial near-degenerate tests. |
| Units and dimensional analysis | MISSING | Dimension vectors, conversion rules and compile-time incompatibility diagnostics. |
| Probability/statistics/information theory | MISSING | Bounded distributions, reproducible RNG contract, inference and entropy modules. |
| Optimization and graph algorithms | MISSING | Explicit complexity limits, cancellation and deterministic tie-breaking. |
| PDE, spectral and advanced numerical methods | MISSING | Optional packages, memory/work budgets and numerical stability acceptance criteria. |
| CAD/EDA and domain mathematics | MISSING | Domain schemas and adapters layered over canonical geometry/numerics; no ambient IO or privilege. |

“MISSING” here means no implementation was found in the inspected canonical owners, not a claim that no code exists anywhere in the repository. Extend this inventory after searching additional modules and tests.

## 6. Conformance fixture plan

Create one versioned fixture schema with:
- operation identifier and contract version;
- typed inputs and expected success/error/trap;
- exact expected output for integer/fixed-point operations;
- absolute, relative and optionally ULP tolerance for floating-point outputs;
- expected evaluation/fuel/work bounds;
- invalid-input class and expected failure behavior;
- target/backend applicability and per-target result metadata.

Minimum fixture families:
1. Scalar boundaries: signed zero, subnormals, infinities, NaN, overflow, underflow, domain errors and conversion boundaries.
2. Vector/matrix/quaternion: zero normalization, overflow, singular matrices, multiplication order, handedness and round-trip transforms.
3. Geometry: endpoint touching, collinear overlap, coincident points, nearly parallel segments, near-zero area, huge and tiny coordinate scales.
4. Numerical analysis: reversed/zero intervals, discontinuities, singular integrands, no-root brackets, endpoint roots, convergence and budget exhaustion.
5. ODE/dynamics: zero/reverse time, incomplete derivatives, non-finite state, step exhaustion, stability and deterministic replay.
6. Resource safety: maximum dimensions, maximum work, cancellation, malformed fixture and no-output-mutation on failure.

## 7. Required next steps

- [ ] M0.1a Search all canonical source/test owners for existing math exports and reconcile this table.
- [ ] M0.1b Attach each API to a source declaration, Typed IR operation, evaluator, verifier rule and backend implementation (or mark the cell missing).
- [ ] M0.2 Define the shared fixture schema and import existing TS/C regression cases without changing semantics.
- [ ] M1 Approve the ABI decision record before introducing aggregate opcodes or changing numeric behavior.
- [ ] M2 Select one small source-callable vertical slice and complete it end-to-end.
- [ ] M3 Add additional backends only after fixture parity and compatibility tests pass.

## 8. Compatibility and security gates

- Preserve `mungil-semantics-v1`, MBIN2 v2, WASM Host ABI v1 and C99 ABI v1.
- Do not add a second parser, VM, Typed IR owner or numeric runtime.
- No implicit heap, recursion, filesystem, network, GPU or native pointer access from math operations.
- Every loop, solver, allocation and callback budget must be explicit and bounded.
- Distinguish deterministic simulation from approximate analysis; do not promise cross-CPU bit identity for host transcendental functions.
- Keep advanced mathematics optional and link-on-use so minimal applications retain a compact footprint.

## 9. Completion status

**M0: PARTIAL.** This document inventories the inspected TypeScript host API, portable C numerical API, source-level number-theory module and proposed ABI. Repository-wide symbol ownership, the complete backend map and the normalized cross-backend fixture corpus are still outstanding.

No implementation, CI execution or merge-readiness claim is made by this inventory document.
