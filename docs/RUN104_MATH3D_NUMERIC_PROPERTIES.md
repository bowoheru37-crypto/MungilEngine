# RUN104 — 3D Math Numeric and Property Hardening

## Finding

The scalar Vec3 and quaternion normalization routines scaled input by the largest absolute component to avoid overflow, but then rejected magnitudes at or below a fixed `1e-30` threshold. This rejected valid finite nonzero float32 subnormal inputs even though the scaling algorithm can normalize them safely in double precision.

## Changes

- Treat only an exactly zero maximum component as degenerate after finite-input validation.
- Preserve scaled normalization so very large finite values do not overflow intermediate squares.
- Add tests for the smallest positive float32 subnormal using `nextafterf(0, 1)`.
- Add quaternion identity and non-commutative multiplication tests.
- Add a 90-degree quaternion-to-matrix convention test.
- Add in-place matrix multiplication coverage.
- Verify output preservation on invalid matrix and zero-quaternion transform inputs.
- Add 2,000 deterministic AABB3 overlap symmetry property cases.

## Contract

- Non-finite inputs are rejected.
- Zero vectors/quaternions are rejected without modifying output.
- Finite nonzero subnormal vectors/quaternions normalize successfully.
- Quaternion multiplication remains the raw Hamilton product; callers explicitly normalize when unit rotation is required.
- Matrix storage remains column-major with column vectors, right-handed coordinates, +Y up, and OpenGL perspective depth range [-1,+1].
- No save format, 2D API, heap policy, Android integration or renderer behavior is changed.

## Validation

Run GCC and Clang builds, native tests, ASan/UBSan, portable-core fuzz CI and Emscripten build/smoke tests on the exact branch HEAD. Keep this PR Draft until all checks pass. No ARM/NEON/assembly path is introduced.
