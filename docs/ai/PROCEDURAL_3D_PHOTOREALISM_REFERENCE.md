# Mungil Procedural 3D Photorealism — Curated Research & Implementation Standard

**Status:** staged implementation reference  
**Scope:** procedural mesh generation, digital sculpting, parametric CAD, PBR materials, lighting, real-time asset delivery, and reference curation.

This document converts selected art, sculpting, CAD, and computer-graphics references into implementation rules for MungilEngine. It does not claim that a procedural mesh becomes photorealistic merely because it has a normal map or a high polygon count. Photorealism requires coherent geometry, physically plausible material response, scale, lighting, camera, and validation together.

## 1. Research curation

### Tier A — standards and production references

1. **Khronos Group — Real-time Asset Creation Guidelines 2.0**  
   https://github.com/KhronosGroup/3DC-Asset-Creation/blob/main/asset-creation-guidelines/RealtimeAssetCreationGuidelines.md  
   Use for file structure, geometry, UVs, material channels, textures, lighting, animation, LOD, delivery, and performance. The guideline is CC BY 4.0; preserve attribution when reusing text or derived material.
2. **Khronos Group — glTF PBR**  
   https://www.khronos.org/gltf/pbr/  
   Canonical material vocabulary: base color, metallic, roughness, normal, occlusion, emissive, alpha, clearcoat, transmission, volume, sheen, specular, iridescence, IOR, and anisotropy. Use only extensions supported by the target renderer/exporter.
3. **glTF 2.0 specification and validator**  
   https://www.khronos.org/gltf/  
   Use GLB as a runtime interchange target, validate all exports, and keep source authoring data separate from optimized runtime assets.
4. **Blender Manual — Sculpting and Remeshing**  
   https://docs.blender.org/manual/en/latest/sculpt_paint/sculpting/  
   https://docs.blender.org/manual/en/dev/modeling/meshes/retopology.html  
   Use blockout, voxel remesh for sculpt iteration, multiresolution for controlled detail, and deformation-aware retopology for animation. Voxel remesh is not a final deformation topology.
5. **Blender Studio — Sculpting Fundamentals**  
   https://studio.blender.org/training/stylized-character-workflow/5d5e6141b01c790d39b7ed4e/  
   Practical brush, symmetry, dynamic topology, and multiresolution learning reference (CC BY material as stated by Blender Studio).
6. **FreeCAD — Sketcher and PartDesign**  
   https://wiki.freecad.org/Sketcher_Workbench  
   https://wiki.freecad.org/PartDesign_Workbench  
   Use constrained sketches, explicit dimensions, feature history, additive/subtractive modeling, and stable parametric dependencies for manufactured and hard-surface assets.
7. **OpenSCAD User Manual**  
   https://openscad.org/documentation.html  
   Use code-defined CSG, modules, parameters, and extrusion for repeatable mechanical/architectural primitives. It is a CAD tool, not a sculpting substitute.

### Tier B — research and advanced procedural methods

8. **Raistrick et al. — Infinite Photorealistic Worlds Using Procedural Generation (CVPR 2023 / Infinigen)**  
   https://openaccess.thecvf.com/content/CVPR2023/papers/Raistrick_Infinite_Photorealistic_Worlds_Using_Procedural_Generation_CVPR_2023_paper.pdf  
   Key lessons: realism comes from procedural rules for both coarse and fine geometry, surface detail, material, natural variation, and scene composition—not noise alone. Infinigen is Blender-based and GPL-licensed; do not copy its code into this repository without license review. Treat it as a research reference and optional external tool.
9. **Fukaya, Daylamani-Zad & Agius — Intelligent Generation of Graphical Game Assets (ACM Computing Surveys, 2025)**  
   https://doi.org/10.1145/3708499  
   Systematic review of 239 accepted papers; use its taxonomy to keep procedural, learning-based, hybrid, and artist-in-the-loop approaches distinct.
10. **Lupiani — Procedural Content Generation for Games (2025)**  
    https://link.springer.com/book/10.1007/979-8-8688-1787-8  
    Practical Blender Python and Geometry Nodes workflows for modular assets, weapons, terrain, L-systems, and GIS-derived environments.
11. **Smelik et al. — A Survey on Procedural Modelling for Virtual Worlds**  
    https://doi.org/10.1111/cgf.12276  
    Use artist-controllable procedural models and semantic parameters rather than opaque randomization.
12. **Freiknecht & Effelsberg — A Survey on the Procedural Generation of Virtual Worlds**  
    https://doi.org/10.3390/mti1040027  
    Use as a taxonomy for terrain, vegetation, buildings, creatures, and natural-world simulation.

### Tier C — practical reference libraries

- **Poly Haven** — https://polyhaven.com/ — CC0 HDRIs, textures, and models; inspect each asset's current license metadata.
- **ambientCG** — https://ambientcg.com/ — CC0 PBR materials, HDRIs, and models; preserve source/license metadata in the asset manifest.
- **Blender Manual** — https://docs.blender.org/manual/en/latest/ — source of truth for Blender modeling, nodes, UV, shading, lighting, color management, and export.
- **FreeCAD documentation** — https://wiki.freecad.org/ — parametric CAD and engineering geometry.
- **OpenSCAD documentation** — https://openscad.org/documentation.html — code-driven solid geometry.
- **Khronos glTF Sample Assets** — https://github.com/KhronosGroup/glTF-Sample-Assets — material and extension interoperability fixtures with attribution records.

Reference images are for visual analysis and measurement, not automatic permission to reproduce a copyrighted character, environment, or artist's exact work. Record source, author, license, attribution, and permitted use for every ingested reference. Never bundle unlicensed reference images into generated game assets.

## 2.1 Curated visual study references

These are visual study links, not assets to redistribute. Re-check each page's license before downloading or embedding source images.

- **Blender Studio — complete planar head sculpt:** https://studio.blender.org/training/stylized-character-workflow/5d3a1bd54bc3ff1bb9513d3e/ — useful for skull planes, facial landmarks, blockout-to-refinement progression, and sculptural simplification.
- **Blender Studio — sculpting fundamentals:** https://studio.blender.org/training/stylized-character-workflow/5d5e6141b01c790d39b7ed4e/ — brush families, symmetry, dynamic topology, and multiresolution.
- **CG Boost — creature sculpt workflow:** https://www.youtube.com/watch?v=tQfFlzHJJ88 — base mesh, silhouette blockout, anatomy passes, retopology, detail layers, and posing.
- **Infinigen visual gallery:** https://infinigen.org/ — study multi-biome natural variation, scale distribution, plant/rock/water relationships, and scene-level composition.
- **PBR channel breakdown:** https://www.khronos.org/gltf/pbr/ — use the official Khronos examples to understand how base color, normal, roughness, metallic, occlusion, transmission, and emissive affect the same surface.
- **Khronos real-time asset examples:** https://github.com/KhronosGroup/glTF-Sample-Assets — compare material and extension examples in a standards-oriented viewer.
- **Anatomy/form reference:** https://blendervisualinvestigation.com/knowledge-base/docs/techniques/modeling-techniques/sculpting/ — brush purpose and the blockout → detail → retopology → bake sequence.

Study images at multiple scales: thumbnail silhouette, orthographic proportion, close-up surface, and final lighting. Do not optimize a generator against a single attractive render; use multiple views and neutral lighting to expose geometry and material errors.

## 2. Visual and sculptural method translated to procedural rules

### A. Observe and decompose before modeling

- Identify category, function, scale, construction era, anatomy, load paths, material, wear, camera, and environment.
- Separate primary silhouette, secondary masses, tertiary details, and negative spaces.
- Establish front/side/back or orthographic landmarks before perspective embellishment.
- For organic subjects, record skeletal landmarks, joint axes, muscle/fat masses, growth direction, and contact points.
- For hard-surface subjects, record dimensions, symmetry axes, wall thickness, seams, fasteners, bevel radii, and assembly relationships.

### B. Sculpt in frequency bands

1. **Primary form:** overall proportions, center of mass, silhouette, large planes, and support.
2. **Secondary form:** muscle groups, folds, armor plates, structural transitions, large chips, and major surface breakup.
3. **Tertiary form:** pores, fine wrinkles, grain, scratches, stitching, tiny bevels, and micro-relief.

Never spend tertiary detail to disguise incorrect primary geometry. Use voxel remesh for blockout transitions; use clean retopology and deformation loops where skinning or simulation requires them. Use multiresolution only within explicit memory and triangle budgets.

### C. Drawing and design techniques

- Gesture and line of action before contour.
- Loomis-style head/torso proportion scaffolds without forcing one body ideal.
- Bridgman-style interlocking masses and plane changes.
- Perspective grids, cross-contours, orthographic turnarounds, section drawings, and exploded views.
- Primary/secondary/tertiary shape language and thumbnail silhouette checks.
- Value grouping before color; controlled focal contrast and lost-and-found edges.
- Material-specific mark-making: grain follows fibers, folds follow tension, scratches follow contact and tool direction, pores vary with anatomical region.
- CAD constraints and feature history for precision objects; sculpting and remeshing for organic objects. Use hybrid workflows where an asset contains both.

## 3. Mungil implementation architecture

The canonical pipeline is:

`Intent → Reference/Constraint Analysis → Constructive Plan → Geometry → Retopology/Normals → UV → PBR Surfaces → Lighting/Camera → LOD → GLB Validation → Runtime`

- `constructiveDrawing.ts`: category, construction, silhouette, value, material, edge, composition, and detail-budget guidance.
- `humanoidGenerator.ts`: deterministic 29-bone humanoid base, skinning, animation, mesh validation, and GLB export.
- `proceduralSurfaceMaterials.ts`: deterministic, seamless micro-surface base-color, normal, roughness, and metalness maps.
- `proceduralPbrTextures.ts`: existing terrain/nature PBR texture generation; keep domain-specific functions here.
- `natureShaders.ts`: existing terrain, water, foliage, and sky shader systems.
- `gltfPreflight.ts`: bounded import/export preflight and runtime safety.
- `Bowo3DViewport.tsx`: real-time preview, camera, lighting, and renderer budget.
- `liveAssetBridge.ts`: validated asset delivery into gameplay slots.

Do not create another humanoid rig, another general PBR texture pipeline, or another GLB validator without first extending the canonical module.

## 4. New procedural surface-map implementation

`src/engine/proceduralSurfaceMaterials.ts` adds a seed-driven, tileable multi-frequency relief field and four data maps:

- Base color: sRGB, near-neutral multiplier to preserve existing vertex-color identity.
- Tangent normal: linear data, low-amplitude micro-relief.
- Roughness: linear data with broad and fine variation.
- Metalness: linear data with a bounded low-metal baseline.

Implementation constraints:
- Seeded periodic value noise; no network calls and no ambient randomness.
- Resolution clamped to 32–256 px.
- Separate color-space handling for color versus numeric data maps.
- Mipmaps and repeat wrapping for stable sampling.
- Explicit `dispose()` ownership; material disposal alone does not dispose textures.
- Realistic/semi-realistic humanoid presets use 64 px (mobile), 128 px (hero), and 192 px (cinematic) maps.
- Stylized/low-poly presets do not pay the extra texture memory cost.

This is a first material-detail layer, not a full scanned-material system. It does not yet provide per-region skin, leather, cloth, hair, or armor material separation, baked AO, displacement geometry, or subsurface scattering.

## 5. Required realism upgrades — staged implementation

### Stage 1 — material correctness
- Split skin, cloth, leather, hair, metal, glass, rubber, and emissive surfaces into semantic material regions.
- Give each region calibrated base color, metallic, roughness, normal, and optional clearcoat/transmission/sheen.
- Add texture-coordinate scale and world/object-space consistency.
- Add AO only with correct UV2 or a supported alternate pipeline; do not silently bind AO to missing UV attributes.
- Validate texture color spaces, channels, UV bounds, non-finite values, and disposal.

### Stage 2 — geometry and sculpt quality
- Replace generic single-field body appearance with semantic body-part volumes and artist-editable proportions.
- Add facial landmarks, eyelids, lips, ears, hands, feet, nails, joints, and believable silhouette transitions.
- Add separate hair cards/strands, cloth layers, hard-surface armor plates, seams, and accessories.
- Generate deformation-aware retopology and validate edge loops around joints.
- Preserve the 29-bone compatibility contract; add optional secondary bones only through a versioned rig contract.
- Add normal/tangent recomputation and degeneracy/self-intersection checks.

### Stage 3 — physically plausible material and lighting
- Use linear-light workflows and explicit sRGB/linear texture contracts.
- Calibrate roughness/metalness against neutral studio HDRI and known reference spheres.
- Add physically plausible key/fill/rim lighting, environment reflections, contact shadows, exposure, and tone mapping.
- Keep emissive contribution separate from surface base color.
- Add optional high-quality offline path tracing for renders; real-time raster and offline render are separate quality targets.

### Stage 4 — asset families and natural processes
- Organic: anatomy, skin/fur/feather/scale flow, growth, age, damage, and environmental adaptation.
- Plants: branching, phyllotaxis, tropism, leaf venation, species constraints, wind response.
- Architecture: parametric footprints, structural bays, facade grammar, openings, materials, and weathering.
- Props/vehicles: CAD-like dimensions, assembly, wall thickness, bevel hierarchy, panel seams, fasteners, and manufacturing logic.
- Terrain: multi-scale erosion, strata, sediment, slope-driven material transitions, and biome constraints.
- Weathering must be causal: exposure, water flow, gravity, touch, impact, and corrosion—not uniform random grunge.

### Stage 5 — validation and art-direction feedback
- Golden renders under fixed camera, exposure, lighting, and color management.
- Silhouette and landmark checks; normal/UV/material validation; triangle and texture budgets.
- Compare material swatches against licensed reference images under matched lighting.
- Record generator version, seed, options, source references, and license metadata.
- Provide deterministic preview, mobile, hero, and offline-cinematic profiles.
- Use a quality report to distinguish geometry correctness, material completeness, rendering fidelity, and runtime suitability. Never collapse these into a single "photorealistic" boolean.

## 6. Target profiles and platform limits

| Profile | Intended use | Budget policy |
|---|---|---|
| Mobile | Android 5.0/API 21 and low-end devices | compact geometry, 64px surface maps, low draw calls, pooled/cancellable work |
| Hero | desktop/web showcase and close gameplay | 128px+ maps, richer geometry, moderate shadows and environment reflections |
| Cinematic/offline | still renders, asset baking, promotional renders | 192–256px procedural maps, higher geometry, offline/path-traced lighting where available |

High-quality asset generation should be offline or asynchronous. It must not block the real-time frame loop. A high-resolution offline render does not imply the same settings are affordable on Android.

## 7. Acceptance criteria

- Same seed + prompt + generator version + options produces byte-stable procedural maps.
- Texture maps have correct color spaces and bounded dimensions.
- GLB export passes the Khronos validator and Mungil preflight.
- Skin weights remain normalized and within the four-influence runtime contract.
- No invalid indices, NaNs, degenerate triangles, missing normals, or out-of-range UVs.
- Material assignments are semantic and survive GLB export/import.
- All generated maps and geometries have explicit disposal ownership.
- Mobile profile respects mesh/texture/draw-call budgets and never triggers cinematic generation synchronously.
- Visual quality is evaluated with fixed, documented camera/light/color-management fixtures.
- Any claim of photorealism is backed by actual geometry, material, lighting, and image review—not merely by a preset name.

## 8. License and provenance policy

- Prefer CC0 references/assets where possible; verify the individual asset record before use.
- Preserve CC BY attribution and license notices.
- Do not import GPL code from Infinigen into MungilEngine without an explicit compatibility review.
- Do not train, bundle, or redistribute images where the source license does not permit the intended use.
- Keep a provenance manifest for every external reference or imported scan.


## 9. Procedural surface profile implementation

The canonical `proceduralSurfaceMaterials.ts` now exposes deterministic surface-response presets: `skin`, `cloth`, `leather`, `metal`, `hair`, `stone`, and `neutral`. These presets alter micro-relief amplitude, roughness variation, directional grain and metalness variation while preserving caller-controlled roughness, metalness and relief overrides.

The map synthesizer evaluates each periodic noise field once per texel and reuses the cached scalar fields across output channels. This removes repeated hashing from the channel pass and bounds working memory to four RGBA output maps plus five single-channel float fields at a maximum of 256 × 256 texels.

Important scope boundary: a profile is a microstructure preset, not semantic material assignment on a character. The current humanoid generator still produces one continuous skinned surface and one material group; assigning skin, hair, cloth, leather and metal to separate anatomical regions requires a later topology/material-region pass and GLB round-trip validation. Do not describe these presets as completed multi-material character authoring.

Regression coverage checks deterministic output, distinct roughness responses, high metalness for the metal preset, unsupported profile rejection, disposal, color-space contracts and bounded dimensions. Browser-side GLB export of DataTexture-backed materials remains a separate acceptance gate.
