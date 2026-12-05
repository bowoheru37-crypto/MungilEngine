# RUN106 — Bounded 3D Geometry Queries

## Scope

Add allocation-free scalar geometry queries to the portable C99 math layer. This is a CPU-side geometry foundation; it does not add a renderer, scene picking UI, physics broad phase, or GPU query API.

## Public API

- `MungilRay3`: origin and direction. Direction is not required to be normalized.
- `mungil_ray3_intersect_aabb`: inclusive slab test; rays beginning inside report distance zero.
- `mungil_ray3_intersect_triangle`: two-sided Moller-Trumbore test; returns distance and barycentric u/v.
- `MungilPlane3` and `MungilFrustum3`: six normalized inward-facing planes.
- `mungil_frustum3_from_matrix`: extracts left/right/bottom/top/near/far planes from a column-major OpenGL clip matrix with depth range [-1,+1].
- `mungil_frustum3_intersects_aabb`: positive-vertex test; touching a plane is considered intersecting.

## Safety and numerical properties

- No heap allocation, recursion, global mutable state, platform API, or dynamic container.
- Inputs are validated for null pointers, non-finite values, invalid AABBs, and zero ray direction.
- Intermediate arithmetic uses double precision to reduce overflow/precision loss from finite float inputs.
- Results are committed only after successful validation and representable float conversion.
- Miss results are deterministic: hit flag zero and numeric outputs zero.
- Triangle test is two-sided and rejects degenerate triangles as misses.
- Frustum extraction fails atomically if any plane is degenerate or invalid.
- Frustum planes use the documented inside convention: signed distance >= 0.
- No arbitrary epsilon is applied to geometry boundaries; exact touching is inclusive for AABB/frustum and triangle barycentric edges.

## Regression coverage

- Ray/AABB: forward hit, origin inside, parallel-axis miss, reverse ray, zero direction and output atomicity.
- Ray/triangle: front/back hit, barycentric output, miss, degenerate triangle, NaN rejection and output atomicity.
- Frustum: identity clip matrix, inside/outside/touching AABBs, invalid matrix and invalid plane.
- Existing math, scene hierarchy, sanitizer, fuzz and WASM suites remain required.

## Compatibility

- Scalar C99 implementation is the reference path for all targets.
- SIMD/NEON acceleration is deliberately deferred until profiling and differential tests justify it.
- API does not change MBC1, project serialization, scene graph handles, renderer ABI, or Android JNI contracts.
