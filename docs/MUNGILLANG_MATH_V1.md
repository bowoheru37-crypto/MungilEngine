# Mungil Math Reference Library v1

**Status:** implemented host-side TypeScript reference module; not yet exposed as .mg source intrinsics or a stable cross-platform stdlib ABI.

Source: src/engine/mungilStdMath.ts  
Tests: src/engine/mungilStdMath.test.ts

## Numeric policy

- Inputs and outputs must be finite IEEE-754 numbers.
- Invalid input, non-finite intermediate result, singular matrix or callback failure returns null.
- Angles are radians internally. Conversion helpers are explicit.
- wrapRadians maps into [-PI, PI).
- Interpolation parameter t is not clamped by lerp; use clamp or smoothstep when a bounded parameter is required.
- smoothstep(edge0, edge1, x) rejects equal or descending edges.
- This module does not promise bit-identical floating-point results across different CPUs, compilers or runtimes. Deterministic simulation needs a separately specified fixed-point or quantized numeric profile.

## Geometry conventions

- Vec2 and Vec3 are immutable value objects.
- normalizeVec2/3 return null for near-zero vectors.
- crossVec3(a,b) uses the right-handed cross product.
- distanceVec3 and vector length use Math.hypot to reduce intermediate overflow/underflow compared with naive sum-of-squares.

## Matrix convention

- 4x4 matrices are Float64Array values with exactly 16 elements.
- Storage is column-major.
- Vectors are column vectors; transforms compose as M * p.
- Translation occupies indices 12, 13 and 14.
- multiplyMat4(a,b) returns a*b.
- transformPointMat4 uses homogeneous w=1 and performs perspective division. It rejects near-zero w.
- inverseMat4 uses Gauss-Jordan elimination with partial pivoting and rejects pivots at or below the configured epsilon.
- This module does not yet provide projection matrices, quaternions, affine decomposition, matrix condition estimates or robust exact predicates for computational geometry.

## Numerical calculus

- derivativeCentral uses a central finite difference and exactly two callback evaluations.
- integrateSimpson uses composite Simpson 1/3 with an even step count from 2 through 4096.
- Callback exceptions, non-finite samples and non-finite accumulated results fail closed.
- These are numerical approximations, not symbolic calculus. Error estimates, adaptive quadrature, root finding and ODE solvers are not yet implemented.
- Callbacks must be deterministic and side-effect-free for reproducible results.

## Resource profile

- Numerical integration has a hard maximum of 4096 steps and 4097 evaluations.
- No unbounded recursion or dynamic work queue is used.
- Matrix operations have fixed-size O(1) work.
- Typed arrays and small immutable objects allocate; this is a reference implementation, not yet a zero-allocation VM intrinsic implementation.

## Extended host reference coverage (math-v2 slice)

The dependency-free TypeScript reference module additionally provides:
- Unit quaternions (normalization, multiplication, axis-angle, vector rotation and spherical interpolation).
- Right-handed OpenGL perspective/orthographic projection and look-at matrices using column-major storage and NDC depth [-1,+1].
- 2D finite segment intersection for a unique point; parallel and collinear overlap intentionally return null.
- Bounded bisection root finding (maximum 128 iterations) with sign-change bracket validation.

These remain host-side reference functions. They are not yet .mg intrinsics, Typed IR operations, MBIN2 opcodes, WASM ABI calls, or C99 backend guarantees. Floating-point analysis remains approximate and platform-dependent. The segment intersection epsilon is a numerical tolerance, not an exact robust-predicate guarantee.

## Next conformance gates

1. Define the .mg syntax and type representation for vector/matrix and numeric values without changing existing i32/q8/bool/void semantics.
2. Add versioned Typed IR operations and verifier rules.
3. Add matching evaluator, MBIN2 lowering/VM behavior, WASM host/core behavior and C99 reference implementation.
4. Add shared golden vectors, property tests, differential tests and malformed-IR negative tests.
5. Benchmark allocations, binary growth and execution on low-end Android ARMv7/ARM64.
6. Only then mark this library callable from MungilLang source or supported on a backend.
