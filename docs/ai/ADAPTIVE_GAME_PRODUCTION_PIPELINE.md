# Adaptive Game Production Pipeline

## Status and compatibility

This is an additive planning contract layered beside `GameSpecV2`, `GameBlueprint`, `ConceptAnalysis`, Prompt Director and the existing unified asset contract. It does not replace those contracts or change existing persisted project payloads. Existing deterministic analyzers remain the offline Tier-0 path; LLM output remains an untrusted proposal and local validation remains authoritative.

## Pipeline comparison

| Existing stage | Existing responsibility | Extension |
|---|---|---|
| ConceptIntelligence | Detect game/character intent, genre/style/mechanics, dimensions, conflicts | Add explicit gameplay-mode, camera/projection, production-profile and asset-discovery decisions |
| GameSpecV2 | Preserve creative intent, emotional design and constraints | Keep it as the creative source; do not overload it with import/download execution state |
| Prompt Director | Produce structured playable design, art/audio/scene prompts | Generate a complete, role-specific asset manifest and acquisition plan |
| GameBlueprint | Seed, genre/style/camera, rules, quests, prefabs, budgets | Adapt through a versioned adapter after plan validation |
| Asset references / LiveAssetBridge | Curated references, inspect files, bind compatible slots | Search -> license review -> bounded download -> inspect -> transform -> bind -> QA |
| Generator QA | Deterministic replay, asset contract, simulation and budgets | Add golden prompt matrix across gameplay, camera, dimensions and media formats |

## Adaptive GameSpec and Blueprint contract

GameSpec v2 remains the creative-intent contract, but its technical profile is now generated from prompt/platform options rather than permanently requiring low-end Android. It records platform targets, target FPS, offline requirement, input methods, performance tier and bounded draw-call/cache/texture budgets. Existing three-argument callers retain the Android-first defaults; new callers can pass a fourth `GameSpecGenerationOptions` object. `GameBlueprint.adaptiveGamePlan` carries the additive production plan without replacing the existing `gameSpecV2`, `generationContext` or scene fields. Multi-agent generation applies the selected dimension and camera to the blueprint and forwards the same platform profile to GameSpec.

## Adaptive decision model

Do not conflate these independent axes:
- Genre (theme/market convention), gameplay mode (verbs and rules), mechanics (atomic interactions), and session structure.
- Dimension (2D/2.5D/3D), projection, camera rig, framing and follow behavior.
- Art direction, rendering technique, asset source, asset format and runtime representation.
- Target platform, input devices, accessibility, offline requirements and performance tier.

Unspecified choices are reversible recommendations, not inferred user requirements. Explicit user choices always win. Conflicts are surfaced; the system must not silently convert a prompt's unusual rules into conventional genre mechanics.

## Asset acquisition and adaptation

The first integrated discovery source is Mungil's existing offline `ASSET_REFERENCE_CATALOG`: compatible built-in SVG/GLB/WAV references can be searched by role and slot, previewed and explicitly applied through `synthesizeAndApplyReferenceAsset`. External provider search/download uses the separate provider port and is not considered enabled until a trusted backend adapter is configured.

For each player, NPC, enemy, companion, boss, prop, environment, HUD, VFX, animation, music, SFX and voice asset, create a typed request with:
1. Semantic description, in-game role, scene usage and target slot.
2. Search queries and accepted formats.
3. License/creator/source metadata requirements and commercial-use decision.
4. Bounded download policy, content hash, MIME/signature validation and archive/path traversal protection.
5. Technical preflight: image dimensions/alpha/color space; sprite frame metadata/pivots; vector feature subset; model hierarchy/scale/axes/rig/materials/animation; audio duration/sample rate/channels/loop points.
6. Adaptation: crop/trim, sprite-sheet slicing, atlas packing, vector rasterization, texture conversion, model normalization/retargeting/LOD/collision proxies, audio transcode/loop metadata, HUD nine-slice and VFX parameterization.
7. Slot compatibility, visual preview, runtime smoke test, budget check and provenance manifest.

Search and download must be separate operations. A search result is not a downloadable asset and a downloaded file is not a validated runtime asset. Never scrape sites that prohibit it, bypass paywalls, or accept unknown licensing for commercial projects. Prefer explicit provider APIs and curated CC0/appropriately licensed packs. Never execute scripts, shaders or project files from untrusted asset archives.

## Media and template coverage

### 2D
Pixel art (single sprites, sprite sheets, tilemaps, palette-indexed), hand-painted, anime/cel, vector/SVG, cut-out/rigged 2D, top-down, side-scroller, platformer, beat-em-up, puzzle, tactics, metroidvania and UI-heavy narrative. Preserve pixel edges; use PNG for lossless masters, WebP only when decoder/alpha behavior is tested, SVG for supported vector UI, and explicit atlas metadata.

### 2.5D
Layered 2D, isometric/oblique projection, parallax backgrounds, billboard characters, depth sorting, normal maps and 2D/3D hybrid props. Parallax is a scene-depth technique, not an image format or a substitute for camera/projection design.

### 3D
Procedural meshes and imported assets. Prefer GLB/glTF 2.0 for interoperable scenes with materials, rigs and animation. OBJ is a static-mesh interchange path; FBX, DAE and BLEND require explicit converter/importer support. Validate skeleton naming, bind pose, animation clips, texture references, scale, axes, materials, polygon budgets and LODs. Keep original files and derived runtime artifacts separate.

## Compression and performance
- Keep source masters immutable; generated optimized assets are reproducible derivatives.
- Select compression per use: lossless PNG for pixel art; WebP for suitable raster content; SVG as source for vector UI; KTX2/Basis only where the renderer supports it; OGG/Opus for streamed music where decoder support is confirmed; short SFX may need lower-latency PCM/ADPCM.
- Measure both transfer size and decoded/GPU memory. A small compressed file can expand dramatically at runtime.
- Use atlases for small related sprites, streaming for large assets, mipmaps/LOD where appropriate, bounded decompression and content-addressed cache.
- Make all budgets profile-driven; do not hard-code low-end Android limits into every platform target.

## Search, reference and provider policy

Recommended external discovery adapters:
- Poly Haven Public API for 3D models, PBR textures and HDRI. Its API exposes asset metadata and file-download links; asset files are CC0, while an application using the live API must visibly credit Poly Haven and send a unique application User-Agent.
- ambientCG API v3 for CC0 materials, textures and related PBR downloads. Keep API versioning explicit; the old v2 docs state that v2 no longer receives updates.
- Kenney asset packs for curated 2D/3D sprites, props, UI and audio; verify the license file for each pack, although Kenney states its asset-page packs are CC0.

Search providers must return source URL, author, license identifier, attribution, file formats, dimensions/technical metadata and a stable download URL or provider-owned download action. Download workers must enforce host allowlists, redirect revalidation, byte/time limits, MIME sniffing, archive extraction limits and malware/content scanning where available. If licensing or integrity cannot be established, mark the asset as review-required and do not auto-include it in commercial builds.

## Acceptance
- Existing GameSpecV2 and GameBlueprint consumers remain compatible.
- Explicit dimension/camera/platform overrides are never overwritten.
- Ambiguous mode remains unknown and is visible as an assumption.
- Golden prompts cover Indonesian/English/mixed language, all dimensions, cameras, modes and art pipelines.
- Every asset request has a role, slot, formats, search terms, license policy and QA gates.
- Search, download, inspect, transform, bind and runtime QA are separate auditable steps.
- Imported assets cannot execute code or bypass runtime budgets.
- Offline deterministic generation still works with no AI provider or internet.

## External format and licensing references

- [Godot supported 3D scene formats](https://docs.godotengine.org/en/stable/tutorials/assets_pipeline/importing_3d_scenes/available_formats.html) — glTF 2.0 recommendation and format limitations.
- [Khronos KTX 2.0 specification](https://registry.khronos.org/KTX/specs/2.0/ktxspec.v2.html) — GPU texture containers, Basis Universal and supercompression.
- [Khronos KTX Artist Guide](https://github.com/KhronosGroup/3D-Formats-Guidelines/blob/main/KTXArtistGuide.md) — texture memory and streaming considerations.
- [Kenney asset licensing FAQ](https://kenney.nl/support) — Kenney's own CC0/public-domain licensing statement; verify the individual pack's included license before use.
