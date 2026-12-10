# Mungil Math Reference Library

**Status:** host-side TypeScript reference implementation. The functions in this document are not yet exposed as stable `.mg` intrinsics or a cross-backend ABI.

Source: `src/engine/mungilStdMath.ts`  
Tests: `src/engine/mungilStdMath.test.ts`

## Numeric policy

- Inputs and outputs must be finite IEEE-754 numbers.
- Invalid input, non-finite intermediate result, singular matrix or callback failure returns `null`.
- Angles are radians internally. Conversion helpers are explicit.
- `wrapRadians` maps into [-PI, PI).
- Interpolation parameter `t` is not clamped by `lerp` or `slerpQuat`; use `clamp` or `smoothstep` when a bounded parameter is required.
- `smoothstep(edge0, edge1, x)` rejects equal or descending edges.
- Floating-point results are not promised to be bit-identical across CPUs, compilers or runtimes. Deterministic simulation needs a separately specified fixed-point or quantized numeric profile.

## Geometry conventions

- `Vec2`, `Vec3` and `Quat` are immutable value objects.
- Vector normalization returns `null` for near-zero vectors.
- `crossVec3(a,b)` uses the right-handed cross product.
- Vector lengths and distances use `Math.hypot` to reduce intermediate overflow/underflow compared with naive sum-of-squares.
- `intersectSegments2` returns the unique finite segment intersection and its parameters `t` and `u`. Parallel and collinear cases return `null`; the epsilon is a floating-point tolerance, not an exact robust-predicate guarantee.

## Quaternion conventions

- Quaternion component order is `(x,y,z,w)`.
- Rotations are right-handed active rotations.
- `quatFromAxisAngle` normalizes the axis and rejects a degenerate axis.
- `rotateVec3ByQuat` normalizes its input rotation before applying it.
- `slerpQuat` normalizes both endpoints, chooses the shortest quaternion arc and does not clamp `t`.

## Matrix conventions

- 4x4 matrices are `Float64Array` values with exactly 16 elements.
- Storage is column-major; vectors are column vectors; transforms compose as `M * p`.
- Translation occupies indices 12, 13 and 14.
- `multiplyMat4(a,b)` returns `a*b`.
- `transformPointMat4` uses homogeneous `w=1` and performs perspective division. It rejects near-zero `w`.
- `inverseMat4` uses Gauss-Jordan elimination with partial pivoting and rejects pivots at or below the configured epsilon.
- `perspectiveMat4` and `orthographicMat4` use right-handed OpenGL clip-space depth [-1,+1].
- `lookAtMat4` constructs a right-handed view matrix and rejects degenerate camera frames.

## Numerical calculus and root finding

- `derivativeCentral` uses a central finite difference and exactly two callback evaluations.
- `integrateSimpson` uses composite Simpson 1/3 with an even step count from 2 through 4096.
- `bisectRoot` requires a finite sign-changing bracket and accepts at most 128 iterations.
- Callback exceptions, non-finite samples and non-finite accumulated results fail closed.
- These functions are numerical approximations, not symbolic calculus. Adaptive quadrature, error estimates and ODE solvers are not implemented.
- Callbacks must be deterministic and side-effect-free for reproducible results.

## Resource profile

- Numerical integration has a hard maximum of 4096 steps and 4097 evaluations.
- Bisection has a hard maximum of 128 iterations, plus the two initial endpoint evaluations.
- No unbounded recursion or dynamic work queue is used.
- Matrix operations have fixed-size O(1) work.
- Typed arrays and small immutable objects allocate; this is a reference implementation, not a zero-allocation VM intrinsic implementation.

## Backend and language support boundary

All functionality above is currently implemented only in the host-side TypeScript reference module. It is **not yet callable from `.mg`**, and no MBIN2 opcode, Typed IR operation, WASM ABI call, C99 implementation or Kotlin/Android parity is claimed. Existing i32/q8 semantics, MBIN2 v2 and WAT/WASM host ABI remain unchanged by this reference-library slice.

## Next conformance gates

1. Define `.mg` syntax and type representation for numeric/vector/matrix values without changing existing i32/q8/bool/void semantics.
2. Add versioned Typed IR operations and verifier rules.
3. Add matching evaluator, MBIN2 lowering/VM behavior, WASM host/core behavior and C99 reference implementation.
4. Add shared golden vectors, property tests, differential tests and malformed-IR negative tests.
5. Verify Android API 21 compatibility, including dependency constraints and emulator/device evidence.
6. Benchmark allocations, binary growth and execution on low-end Android ARMv7/ARM64.
7. Only then mark the library callable from MungilLang source or supported on a backend.

## Bounded 2D geometry slice

- aabb2 creates immutable ordered axis-aligned bounds; malformed or non-finite bounds are rejected.
- containsPointAabb2 is inclusive by default; strict interior checks are explicit.
- intersectAabb2 treats edge/corner contact as a valid zero-area overlap.
- closestPointOnSegment2 clamps projection to a closed segment and handles zero-length segments.
- signedTriangleArea2 preserves vertex winding (positive counter-clockwise, negative clockwise).
- These are host-side TypeScript reference functions only. They do not add .mg syntax, Typed IR operations, MBIN2 opcodes, WASM ABI calls, C99 or Kotlin support. The area function is a floating-point determinant, not an exact robust orientation predicate.



## Adaptive numerical integration

- integrateAdaptiveSimpson adds bounded adaptive Simpson 1/3 quadrature.
- The implementation uses an explicit stack rather than recursion, reuses each interval's endpoint/midpoint samples, and applies compensated summation to accepted interval contributions.
- The default absolute tolerance is 1e-9; the default maximum is 4096 callback evaluations and depth 20. Hard limits are 16,384 evaluations and depth 20.
- The function returns the approximate value, actual callback evaluation count, summed local error estimate and accepted interval count.
- It returns null for invalid/non-finite inputs, callback errors, unrepresentable subdivisions, exhausted budgets or failure to meet tolerance by the depth limit. It never silently returns a result after budget exhaustion.
- The error is an adaptive Simpson estimate, not a formal proof or a substitute for analyzing discontinuities and singularities. Callbacks should be deterministic and side-effect-free.
- This remains a host-side TypeScript reference implementation. It is not exposed to the Mungil source compiler, MBIN2, WASM, C99 or Kotlin until the versioned Typed IR and backend conformance gates pass.


## Trigonometric and hyperbolic functions

- Public trigonometric helpers accept radians; inverse trigonometric helpers return radians.
- sin, cos, tan, asin, acos, atan and atan2 validate finite inputs and outputs. Inverse sine/cosine enforce the closed unit interval; atan2 returns null for the zero vector.
- tanRadians rejects values whose computed cosine magnitude is at or below the caller's positive pole epsilon (default MUNGIL_EPSILON), rather than returning an unstable near-pole result.
- sinh, cosh, tanh, asinh, acosh and atanh enforce finite results and their real-domain boundaries. Overflow and invalid domains return null.
- These functions are host-side TypeScript reference helpers and are not yet callable from .mg or parity-verified on MBIN2, WASM, C99 and Kotlin.


## Portable C99 numerical-calculus slice (PR #291)

The optional portable core now contains bounded adaptive Simpson quadrature and bisection root finding in `portable-core/src/numerics.c`. It uses a fixed-capacity stack, no heap allocation, explicit tolerances and work budgets, compensated accumulation, and fail-closed behavior. See [Mungil Portable Numerics v1](MUNGILLANG_NUMERICS_V1.md) and shared vectors in `portable-core/tests/numerics_conformance_v1.json`.

This is a C99 library capability only. It is not yet a `.mg` intrinsic, Typed IR operation, MBIN2 opcode, exported WASM ABI function, or Kotlin API. Do not mark the overall mathematics domain complete until the canonical language and cross-backend conformance gates pass.


## Portable C99 numerical-calculus slice

The optional portable core also provides C99 adaptive Simpson quadrature and bisection root finding in `portable-core/src/numerics.c`. This is a separate C library capability with bounded work and no heap allocation; it does not imply that the TypeScript helpers or these C functions are callable from `.mg` or exposed through MBIN2/WASM/Kotlin. See [Mungil Portable Numerics v1](MUNGILLANG_NUMERICS_V1.md).


## Bounded ordinary differential equations

- integrateRk4 implements classical fixed-step fourth-order Runge-Kutta for first-order systems y'=f(t,y).
- The state dimension is limited to 32 and the step count to 4096. Work is exactly four derivative evaluations per step.
- The solver accepts forward or reverse time integration, rejects non-finite values and unrepresentable time subdivisions, catches callback failures, and returns null rather than a partial state.
- Scratch data uses fixed typed arrays; the callback must be deterministic and must not mutate the supplied state view.
- RK4 is intended for non-stiff systems. It is not adaptive, does not estimate local error, and is not suitable as a universal replacement for implicit stiff solvers.
- This remains a host-side TypeScript reference function; it is not yet a .mg intrinsic or MBIN2/WASM/C99/Kotlin parity claim.


## Bounded ordinary differential equations

- `integrateRk4` implements classical fixed-step fourth-order Runge-Kutta for first-order systems \(y'=f(t,y)\).
- State dimension is limited to 32 and the step count to 4096. Work is exactly four derivative evaluations per step.
- The solver accepts forward or reverse time integration, rejects non-finite values and unrepresentable time subdivisions, catches callback failures, and returns `null` rather than a partial state.
- Scratch data uses fixed typed arrays; the callback must be deterministic and must not mutate the supplied state view.
- RK4 is intended for non-stiff systems. It is not adaptive, does not estimate local error, and is not a substitute for implicit stiff solvers.
- This remains a host-side TypeScript reference function; it is not yet a .mg intrinsic or MBIN2/WASM/C99/Kotlin parity claim.
