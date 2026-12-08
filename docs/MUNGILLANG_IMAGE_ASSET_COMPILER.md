# MungilLang Image Asset Compiler

**Status:** Phase 1 implementation in PR #226; exact-head CI and runtime integration are pending.

## Purpose

Compile PNG, WebP and SVG source files into bounded, deterministic game-asset descriptors for the existing MungilEngine asset and rendering subsystems. This is an additive compiler stage, not a replacement for the typed `.mg` frontend, AssetRegistry, asset manager, sprite atlas packer or Canvas2D renderer.

## Phase 1 contract

The current `src/engine/imageAssetCompiler.ts` stage:

- accepts PNG, WebP and SVG byte buffers with a 32 MiB source ceiling;
- reads PNG IHDR and WebP VP8X/VP8L/VP8 dimensions without allocating decoded pixel buffers;
- applies a 16,384-pixel dimension ceiling by default;
- rejects SVG active content, event handlers, non-fragment resource references, processing instructions other than the XML declaration, external CSS and entity declarations;
- validates asset IDs, source file names, MIME declarations and asset categories;
- compiles optional uniform sprite grids into frame rectangles;\n- slices caller-decoded RGBA buffers into bounded frame buffers, trims transparent margins, preserves source rectangles and bottom-center pivots, and enforces a 64 MiB decoded-input / 32 MiB copied-output ceiling;
- validates explicit movement-state ranges (idle, walk, run, jump, fall, attack, hurt, death);
- emits deterministic metadata/checksum and delegates atlas packing to the existing bounded `buildSpriteAtlas` implementation.

A suggested movement state is metadata only. It does not assert that source frames exist for that state. Missing movement frames must remain marked as missing until supplied by the user or produced by an explicitly configured image-generation provider.

## Required next phases

1. **Decode and normalize:** use a bounded worker to decode PNG/WebP/SVG into RGBA, normalize color space and premultiplication, enforce decoded-pixel and memory ceilings, and release temporary buffers deterministically.
2. **Subject extraction:** provide user-guided masks/regions first; optional AI segmentation/background removal must be provider-backed, cancellable, quota-limited and preserve the untouched original.
3. **Sprite extraction:** crop validated frame regions, trim transparent margins, retain pivots/origins and collision hints, and generate stable frame IDs.
4. **Animation authoring:** map available frames to state clips; expose missing-state warnings; support user-authored timing, loop and transition metadata. Do not fabricate animation frames.
5. **Asset graph registration:** emit canonical manifest references and dependencies, register binary payloads through the existing AssetRegistry/asset manager, and use the existing atlas packer.
6. **Studio workflow:** add preview, frame timeline, mask editor, pivot/collision controls, tier preview, and export/import validation to the existing Image Studio rather than introducing a parallel editor.
7. **Runtime conformance:** verify Canvas2D animation playback, renderer compatibility, cache/ref-count lifecycle, low-memory tier budgets and Android device behavior.

## Output kinds

- character and NPC: source image, frame descriptors, pivots, optional collision profile and movement-state clips;
- prop: object sprite and optional idle/damage clips;
- HUD: UI sprite metadata and scalable-safe dimensions;
- background: parallax/layer metadata and tiling policy;
- tile: tile dimensions, grid coordinates, autotile metadata and atlas references;
- sprite: generic reusable sprite/frame asset.

## Acceptance gates

- malformed or oversized inputs fail closed with stable diagnostics;
- SVG output is never trusted before sanitization;
- raster metadata inspection does not claim pixel decode or segmentation;
- atlas packing stays within the canonical page/byte limits;
- all emitted frame/state references resolve;
- no generated clip references a frame outside the compiled frame table;
- original source bytes remain recoverable and edits are non-destructive;
- exact-head Web CI, security tests and production build pass before merge;
- Cloud Run, provider and low-end Android checks are reported separately from local unit tests.
