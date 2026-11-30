# Run 5 — technical audit and implementation record

## Input artifacts reviewed

- `workspace.zip`: TanStack/React workspace containing Aetherfall game source (`src/game/*`), Three.js renderer, gameplay simulation, animation, audio and HUD.
- `mungil-ai-game-platform-prototype.zip`: earlier reversible MUNGIL sidecar prototype, editor extensions, collision editor, MCP server, demo and prior research.
- `archipelago-drift-playable.html`: standalone Canvas2D arcade vertical slice; it is not the Aetherfall game or a complete engine.

The current workspace's `src/game` contains `createGame.ts`, `sim.ts`, `render.ts`, `terrain.ts`, `content.ts`, `audio.ts`, `score.ts` and `herald.ts`. Aetherfall is a 3D MOBA-style game built on Three.js, not a universal game editor. The MUNGIL sidecar remains a separate artifact and is not silently treated as integrated into this React workspace.

## Concrete findings addressed

1. Unbounded simulation backlog: `FixedStepClock` caps frame delta, bounds substeps and explicitly drops excess accumulated time.
2. Background/resume timing: visibility changes clear inputs, pause the clock and reset timestamp on resume.
3. Repeated listeners/teardown: `ResourceScope` owns game input, pointer, resize and visibility listeners; disposal is idempotent.
4. Pointer capture errors: guarded pointer capture; pointer cancellation and lost capture clear drag state.
5. Input bounds: mobile stick and camera-turn inputs are clamped; ability slots are validated.
6. Storage failure: records are validated and bounded; storage writes fail safely.
7. Audio lifecycle: missing WebAudio is tolerated; rejected resume promises are handled; late track loads are invalidated on dispose; AudioContext closes on teardown.
8. Quality profile: conservative device profile; low tier uses 30fps render cadence, 1.0 pixel-ratio cap, no shadow maps and cheaper water material. Automatic quality upgrades are disabled because CPU-side frame work does not prove GPU headroom.
9. Dynamic scene cleanup: group factories register owned resources; removed groups dispose idempotently; shared materials and shared cached GLTF resources are not disposed by individual entities.
10. Per-frame allocations: reusable render `Set`, bounded ring visibility loop, direct map cleanup.
11. Simulation hot path: bounded counting loops replace repeated `.filter()` arrays for wave capacity and tower counts.
12. Runtime hardening: new object pool, uniform-grid broadphase, isometric/pseudo-3D projection and DDA raycaster; renderer capability resolver; art-direction/genre budgets; byte-accounted LRU memory ledger; encoded-path and bounded-storage validation.

## Runtime modules

`src/game/runtime/` now contains:
- `core.ts`: fixed-step clock, resource scope, device profiles, quality governor, seeded RNG, FSM, asset validation and bounded JSON storage.
- `contracts.ts`: renderer, physics, asset, audio and runtime project contracts.
- `kernel.ts`: ordered lifecycle orchestration and fault cleanup.
- `pool.ts`: fixed-capacity object pool.
- `spatial.ts`: bounded uniform-grid broadphase.
- `projection.ts`: isometric, pseudo-3D and grid raycasting helpers.
- `capabilities.ts`: renderer selection without false 3D-to-2D fallback.
- `profiles.ts`: genre and art-direction starter budgets.
- `memory.ts`: LRU resource budget and pinning.

## Verification performed

- `node --experimental-strip-types --test src/game/runtime/core.test.ts`: 25 tests pass.
- Strict TypeScript check of runtime modules: PASS.
- Node syntax checks of gameplay source: PASS in the previous Run 5 pass.
- `node tests/run.js`: MUNGIL editor sidecar PASS.
- `node tests/mcp-smoke.js`: MCP initialization, discovery, physics mutation, world-transform query, malformed JSON and oversized message guards PASS.
- `node scripts/run-all-tests.mjs`: script group 189 pass / 8 existing brand/share-card fixture failures; TypeScript test group 32 pass / 2 blocked by missing `@tanstack/react-start` and `jose` dependencies.

## Important limitations

- No repository was cloned. GitHub metadata/README research was performed remotely for a representative subset; 60 repositories are catalogued as references/candidates. No source code is claimed as copied or merged.
- No APK/AAB was built or signed.
- No physical itel A70 FPS, GPU time, thermal, battery or memory measurements were captured.
- The Aetherfall renderer uses Three.js `WebGLRenderer`; current Three.js releases removed WebGL1 support. Android 5 support needs a separate Canvas2D/legacy-WebGL backend and compatibility validation. The existing 3D Aetherfall renderer is not a Canvas2D fallback.
- The Aetherfall game workspace is not the MUNGIL visual editor. The sidecar remains a reversible extension layer pending verified editor integration seams.
- The new runtime helpers are reusable primitives, not full implementations of all genre-specific physics, animation, AI, world simulation, multiplayer, advanced rendering or video-generation systems.
