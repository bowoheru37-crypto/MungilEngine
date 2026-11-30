# MUNGIL Engine — Run 7

Run 7 continues the preserved Run 5/6 workspace. No original source baseline was replaced.

## New runtime modules

- `aetherfall-workspace/src/game/runtime/renderers/canvas2d.ts` — concrete Canvas2D renderer adapter for 2D, isometric 2.5D and pseudo-3D command scenes.
- `aetherfall-workspace/src/game/runtime/project-document.ts` — versioned renderer-neutral project schema, validation, bounded undo/redo and storage helpers.

## Research

- `aetherfall-workspace/docs/ENGINE_REFERENCE_RESEARCH_RUN5.md`
- `aetherfall-workspace/docs/ENGINE_REFERENCE_RESEARCH_RUN6.md`
- `aetherfall-workspace/docs/ENGINE_REFERENCE_RESEARCH_RUN7.md`

## Verification

- Runtime tests: 35/35 passed.
- Strict TypeScript check for runtime modules: passed.
- MUNGIL sidecar tests and MCP smoke tests: passed.
- Original MUNGIL HTML hash and original Archipelago HTML hash unchanged.

## Boundaries

This increment does not implement WebGL1/WebGL2 adapters, full editor integration, asset import/export, APK/AAB packaging, browser automation, or physical itel A70 benchmarks. Canvas2D is not a perspective 3D renderer. The Aetherfall runtime and MUNGIL editor sidecar remain distinct artifacts.
