# RUN73 — Renderer Foundation

**Status:** Backend-neutral renderer submission foundation implemented. No concrete GLES3 or WebGL2 GPU backend is claimed.

## Scope delivered

- `Camera3D`: validated perspective projection, look-at view matrix and view-projection composition using reusable float32 storage.
- `RendererCapabilities3D`: explicit backend capability contract.
- `RenderBackend3D`: narrow graphics-context-thread backend interface.
- `Renderer3D`: bounded command queue, copied model matrices, handle validation and adjacent compatible-command batching.
- JVM tests for camera validity, degenerate camera inputs, queue bounds, invalid handles, batching and stale-camera rejection.

## Runtime constraints

- Queue capacity is fixed at construction (default 256; hard maximum 4096).
- Model matrices are copied into preallocated storage at submission.
- Submission and batching do not allocate per command.
- No shader compilation, resource creation, I/O, sorting, or AI inference occurs in the frame submission path.
- Only adjacent commands with the same mesh and material are coalesced. The renderer deliberately does not reorder transparent or opaque commands.
- Backend calls must occur on the owning graphics context thread.
- Backend implementations must treat matrix storage as read-only and consume it synchronously.
- Backend exceptions propagate; renderer frame state is reset in a finally path.

## Not implemented

- No actual OpenGL ES 3.0, WebGL2, Vulkan or WebGPU backend.
- No GPU buffer/texture lifecycle, shader compiler/cache, material system, depth-state API, render targets, instancing implementation, frustum culling, sorting, transparency policy or GPU timing.
- Capability fields describe backend support; they do not enable a feature by themselves.
- No performance or FPS claims until measured on representative low-end Android and desktop/browser devices.

## Next gates

1. Implement GLES 3.0 backend behind `RenderBackend3D` with context-loss-safe resource handles.
2. Implement WebGL2 adapter separately; keep API and shader variants capability-gated.
3. Add explicit depth/cull/blend state and opaque/transparent pass boundaries.
4. Add frustum culling and deterministic draw-list generation outside the simulation loop.
5. Add resource lifetime tests, context-loss tests and device benchmark capture.
