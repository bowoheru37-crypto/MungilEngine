# RUN105 — Bounded 3D Scene Hierarchy

## Scope

Add a small allocation-free scene hierarchy to the existing portable C99 core. This is a scene-transform foundation, not a renderer, general ECS, physics solver, or full 3D engine.

## Public API

- Header: `portable-core/include/mungil/scene3d.h`
- Implementation: `portable-core/src/scene3d.c`
- Default capacity: 128 nodes; compile-time configurable within 1..256.
- The 256-node ceiling bounds the temporary matrix/path arrays used by world updates on mobile thread stacks.
- Handles contain slot and 32-bit generation; stale handles are rejected.
- Parent is optional; a null parent argument makes the node a root.
- Destroying a node with active children is rejected. Callers must detach/reparent children explicitly.
- Parent cycles, self-parenting, invalid handles and corrupted chains fail with a status rather than recursing.

## Transform semantics

- Local transforms are translation + quaternion rotation + scale.
- World matrix composition is `parent_world * local_matrix`.
- Matrix convention inherits RUN100: column-major, column vectors, right-handed world, +Y up.
- Quaternion inputs are normalized by the existing scalar math routine when matrices are built.
- Setters validate before mutating node state.
- World updates compute into bounded temporary arrays and publish only after every active node resolves successfully.

## Resource and runtime properties

- No heap allocation, platform API, global mutable state, recursion or dynamic container.
- Node storage is fixed-capacity.
- Parent traversal is bounded by node capacity.
- World update uses fixed-size temporary matrix, path and resolved arrays with a compile-time ceiling of 256 nodes.
- A malformed/cyclic hierarchy cannot partially publish world matrices.
- Destroy advances generation to prevent stale-handle aliasing.

## Tests

- Three-level parent/child transform composition.
- Self-parent and ancestor-cycle rejection.
- Invalid parent handle rejection.
- Parent deletion rejection while children exist.
- Explicit detach, destroy and slot reuse with generation change.
- Invalid transform update leaves previously published world matrices unchanged.
- Full-capacity reverse-ordered chain exercises the maximum unresolved parent path.
- Capacity exhaustion is explicit.

## Boundaries

- This API does not serialize scene state; never write the C struct memory layout directly to project files.
- No scene snapshot ABI, renderer commands, GPU handles, ray queries, frustum culling, physics or Android JNI are added here.
- Existing 2D world and save format remain unchanged.
- The core remains independent of Android/Kotlin until a separate ABI, ownership, threading and lifecycle integration is reviewed.

## Validation

Run GCC and Clang with warnings, ASan/UBSan, native regression tests, fuzz workflows and Emscripten build/smoke checks on the exact PR HEAD. Keep the PR Draft until all applicable workflows pass. Hardware renderer and thermal acceptance remain separate.
