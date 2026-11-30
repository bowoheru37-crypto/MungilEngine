# RUN52 — Portable Collision Geometry Primitives

## Scope and boundaries

RUN52 extends the RUN51 C99 core with allocation-free, platform-neutral axis-aligned bounding-box (AABB) operations. It does not change Android, Gradle, Compose, APK packaging, the RUN32 TypeScript workspace, or platform UI/runtime scripts.

## Implemented in this branch

- `MungilAabb`: signed 16.16-compatible min/max coordinates.
- `mungil_aabb_validate`: rejects inverted bounds and null arguments.
- `mungil_aabb_overlaps`: strict-area overlap; edge-only contact is not overlap.
- `mungil_aabb_contains_point`: inclusive point-on-boundary behavior.
- `mungil_aabb_translate`: saturating translation with no signed overflow.
- Output structures are not modified on validation errors.
- No heap allocation, I/O, OS dependency, floating-point math, or new third-party dependency.
- Regression tests cover overlap, edge contact, inclusive point bounds, invalid bounds, null arguments, translation, and INT32 saturation.
- Serialization now checks the exact output size derived from active records instead of requiring a maximum-capacity buffer.
- Deterministic randomized property tests exercise overlap symmetry and translation invariance across 3,000 generated AABB pairs.

## Design rationale

The API is deliberately limited to geometry primitives. It is not yet a rigid-body solver or a broad-phase collision manager. Keeping geometry separate from world storage allows the same helpers to be reused by a renderer, editor, hit-test, tile map, or later physics module without forcing every entity to carry a collider.

The overlap convention is explicit: two AABBs overlap only when their interiors intersect on both axes. A shared edge or corner alone is not a collision. Point containment includes the boundary. Degenerate boxes are valid for point/line queries but have no positive-area overlap.

## Verification gates

- GCC + ASan/UBSan CI.
- Clang + ASan/UBSan CI.
- CTest regression suite, including exact-size serialization and deterministic AABB property tests.
- Review C99 portability and warning cleanliness.
- Add property/fuzz tests for random valid and inverted bounds.
- Verify deterministic behavior at INT32_MIN/INT32_MAX.
- Do not claim runtime performance gains until benchmarked against representative scenes.

## Follow-on work

1. RUN53: save-format v2 with header-integrity coverage, v1 compatibility, exact-size serialization, malformed-input fuzzing and atomicity tests.
2. RUN54: bounded broad-phase candidate generation; benchmark uniform grid versus fixed-capacity sweep-and-prune before selecting one.
3. RUN55: fixed-step timing contract, bounded catch-up, dropped-time accounting and deterministic event ordering.
4. Later: narrow-phase circle/AABB/capsule tests, swept collision/TOI, contact lifecycle and optional impulse solver. Keep these independent of host rendering/audio APIs.

## Upstream design references

- Box2D collision primitives, AABB tree, shape casts and contact concepts: https://box2d.org/documentation/md_collision.html
- Box2D simulation guidance on fixed time steps, broad/narrow phases and determinism: https://box2d.org/documentation/md_simulation.html
- Box2D dynamic tree design: https://box2d.org/documentation/group__tree.html
- Box2D determinism notes and trade-offs: https://box2d.org/documentation/md_faq.html

These are algorithm/design references only. No Box2D source, code, or dependency has been copied into MUNGIL.

## Status

This branch contains source and regression-test changes. The implementation is not considered validated until the branch CI run completes successfully. No device, emulator, browser, WASM, or retro-hardware test is claimed.
