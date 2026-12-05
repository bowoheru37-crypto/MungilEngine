# RUN100 — Portable 3D Math Foundation

## Scope

This change starts Phase A of the binary-first 3D runtime roadmap. It extends the existing portable C99 core; it does not create a second engine, modify the Android app module, or claim that a complete 3D renderer is available.

## Public contract

- Header: `portable-core/include/mungil/math3d.h`
- Implementation: `portable-core/src/math3d.c`
- Tests: `portable-core/tests/test_mungil.c`
- Matrix storage: column-major; vectors are column vectors.
- Coordinate convention: right-handed, +Y up.
- Perspective depth convention: OpenGL clip-space Z in [-1,+1].
- Scalar C99 is the reference implementation. No heap allocation, global mutable state, platform API, or SIMD assumption is introduced.
- Functions validate null pointers and non-finite inputs. Output values are committed only after successful validation.
- Degenerate vector/quaternion normalization returns `MUNGIL_ERR_RANGE`; callers must choose their own deterministic fallback.

## Implemented primitives

- Vec3 add/subtract/scale/dot/cross/normalize.
- Quaternion normalize and Hamilton product.
- Mat4 identity/multiply, transform composition, perspective projection.
- AABB3 validation and strict overlap test (touching faces are not overlap).

Double-precision intermediates are used for selected scalar operations to avoid intermediate float overflow. Public storage and ABI remain float32.

## Validation

The existing Portable Core CI is configured to compile this source in the same library for GCC and Clang, with ASan/UBSan, and in the Emscripten build. Unit coverage includes extreme finite components, degenerate normalization, matrix identity/transform, invalid projection inputs, AABB touching/overlap, and output-preservation on error.

CI has not yet reported results for this branch. Do not treat source creation as a passing build or release approval.

## Not included

- No ARM assembly, NEON intrinsics, JNI, Android CMake/Gradle wiring, renderer, scene graph, physics solver, or GPU resource ownership.
- No changes to the existing Kotlin 3D math or Android renderer.
- No serialized layout or save-format change.

## Next gates

1. GCC and Clang builds plus ASan/UBSan must pass.
2. Add property/differential tests for quaternion multiplication, matrix composition and AABB invariants.
3. Benchmark scalar math on ARMv7 and arm64 before considering NEON.
4. Add Android JNI only after lifecycle ownership, ABI packaging and fallback behavior are specified and tested.
5. Integrate this API through one adapter; do not fork simulation state between Kotlin and C.
