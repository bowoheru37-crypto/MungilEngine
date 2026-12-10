# Mungil Procedural Visual Creation System
## Research, Art Fundamentals, Technical Pipeline and Implementation Plan

Status: design and integration specification for PR #324. This document does not claim that every planned feature is implemented. The current branch already contains the constructive drawing planner, humanoid generator, deterministic PBR micro-surface maps, pixel sprite engine and GLB preflight; subsequent phases must extend those owners rather than create parallel systems.

## 1. Product objective

Build one deterministic, data-driven visual creation pipeline that can construct, shade, render, validate and export:
- Photoreal and semi-real human / humanoid characters.
- Anime, manga, toon, MMD-inspired and chibi characters.
- Faces, hair, hands, feet, body types, expressive poses, clothing and dresses.
- Animals, creatures, props, vehicles, furniture, architecture and natural environments.
- Pixel-art sprites, sprite sheets, 2D illustrations, UI art and animation.
- Parametric CAD-like hard-surface assets and technical geometry.

“Photorealistic” is a quality target, not a guarantee from procedural noise. It requires coherent shape, correct anatomy, high-quality topology, calibrated materials, lighting, camera, color management, and validation against licensed visual references. External image references are study material only unless their reuse license is explicitly verified.

## 2. Current integration baseline

Existing canonical owners discovered in this branch:
- `src/engine/constructiveDrawing.ts`: deterministic construction grammar, category guides, drawing stages, composition and validation.
- `src/engine/humanoidGenerator.ts`: seeded humanoid mesh, 29-bone rig, four-influence skinning, animation clips, quality tiers and GLB export/preflight.
- `src/engine/proceduralSurfaceMaterials.ts`: seeded seamless base-color, normal, roughness and metalness micro-surface maps with explicit color spaces and disposal.
- `src/engine/pixelSpriteEngine.ts` and `src/engine/spriteAtlas.ts`: existing pixel-art and atlas pipeline.
- Existing art-style filtering, style registry, glTF preflight, animation library and rendering stack remain canonical.

Current constraints:
- Extend existing APIs and data contracts; do not create another humanoid generator, rig, sprite engine, material system, renderer or GLB validator.
- Preserve deterministic seeds, stable output for equal inputs, explicit resource disposal and bounded allocations.
- Keep the Android 5.0 / API 21 low-end device path. High-quality/offline/cinematic features must be optional tiers with graceful fallbacks.
- Preserve current rig compatibility until a versioned migration and retargeting tests prove otherwise.
- The PBR maps already present are micro-surface variation, not semantic skin/cloth/metal authoring, a detailed sculpt bake, or completed photorealism.

## 3. Curated art fundamentals and construction grammar

### 3.1 Drawing and visual analysis
Use a layered process:
1. Intent and reference analysis: subject, camera, focal length, view, style, target resolution and material.
2. Thumbnail silhouettes: 3–5 low-detail alternatives; compare readability and negative spaces.
3. Gesture and line of action: center of gravity, action line, balance, rhythm and weight-bearing contacts.
4. Primary volumes: sphere, ellipsoid, box, cylinder, wedge, tapered volume and simple sweep.
5. Secondary anatomy / structure: landmarks, joints, planes, overlaps, construction axes and cross-contours.
6. Perspective: horizon, 1/2/3-point vanishing systems, camera projection, scale falloff and foreshortening.
7. Silhouette cleanup and topology.
8. Value grouping: light, halftone, core shadow, reflected light, cast shadow and occlusion.
9. Material and color pass.
10. Edge hierarchy, focal detail and final validation.

Study methods rather than copying a particular artist's finished work. Gesture and construction: Glenn Vilppu; head proportion and planar simplification: Andrew Loomis; interlocking anatomy planes: George Bridgman; dynamic figure exaggeration: Burne Hogarth; perspective and architecture: measured perspective construction and architectural drafting. These are study traditions, not external code dependencies.

### 3.2 Face from simple geometry
Represent a head first as a cranial ellipsoid plus a tapered jaw / wedge. Add:
- A head orientation frame: centerline, brow line, eye line, nose base, mouth line and chin.
- Face planes: forehead, brow ridge, cheekbones, nose bridge / tip / alae, muzzle, jaw and chin.
- Landmark ratios as editable guides, not universal fixed beauty standards.
- Separate eye sockets, eyelids, eyeballs, iris, pupil, tear duct and brows; eyes must follow the rotated head surface.
- Nose bridge and tip as volume transitions, not a floating triangle.
- Mouth opening, lip volumes and corners attached to the muzzle plane.
- Ear placement and visible near/far asymmetry.
- Expression controls through brow, eyelid, cheek, jaw and mouth landmarks.
- Style profiles for realistic, anime, manga, chibi and graphic simplification; never force the same proportions across styles.

Quality checks: facial symmetry is view-dependent, gaze directions agree, features stay attached under expression, profile silhouette is coherent, and no facial parts intersect unexpectedly.

### 3.3 Hair
Model hair in layers:
- Scalp cap / scalp mask and hairline boundary.
- Major masses and parting direction.
- Guide curves following flow and gravity.
- Secondary clumps with controlled taper and curvature.
- Fine strands only where they improve silhouette, highlights or close-up readability.
- Density masks, length masks, root-to-tip color, anisotropic highlights and strand variation.
- Wind / motion response with root attachment and collision constraints.
- LOD: cards or simplified clumps at distance, curves for hero assets, fine strands only for offline/high-end rendering.

Avoid uniform radial spikes, identical strand lengths, random noise without flow, and excessive strand counts. Use deterministic Poisson-like root placement and region-specific masks.

### 3.4 Body, hands, feet and poses
Construct from a gesture skeleton and articulated masses:
- Head, ribcage and pelvis each have independent orientation frames.
- Spine links ribcage to pelvis; shoulder girdle and clavicle connect arms; hip sockets connect legs.
- Limb segments use joint centers and tapered ellipsoids; knees, elbows, wrists and ankles must bend along plausible hinge / cone limits.
- Hands: palm block, wrist, thumb saddle, finger chains and differentiated finger lengths.
- Feet: heel, instep, ball, toes and sole contact plane.
- Pose solver evaluates balance, support polygon, center of mass, joint limits, self-intersection and ground contact.
- Preserve diverse body proportions and body types; do not treat a single idealized proportion as anatomy truth.
- Add deformation-aware topology around shoulders, elbows, wrists, hips, knees, ankles, neck and face.

### 3.5 Clothing and dress design
Garments are layered patterns, not merely colored body meshes:
- Define garment category, pattern pieces, seam graph, grain direction, ease, thickness, closure and material.
- Generate 2D panels from measurements / parametric pattern blocks; sew or loft into 3D.
- Simulate gravity, collision, friction, stretch and bending with a stable cloth solver.
- Add fold families from tension, compression, hanging, contact and wind; folds must be caused by garment constraints.
- Use separate material presets for cotton, silk, satin, denim, leather, wool, lace, metal trims and translucent fabric.
- Include modesty / coverage and collision settings as asset parameters, not hidden assumptions.
- LOD uses baked folds and simplified collision geometry for mobile.

### 3.6 Anime, manga and MMD-inspired assets
Use explicit style profiles:
- Anime: simplified facial planes, controlled eye scale, graphic hair clumps, cel ramps and selective line work.
- Manga: silhouette-first ink, line-weight hierarchy, screentone / halftone, panel-aware contrast and monochrome export.
- Chibi: deliberate head/body ratio, simplified joints and readable silhouette.
- MMD interoperability: research PMX/PMD model, VMD motion and VPD pose concepts; map to versioned import/export adapters rather than making MMD the internal skeleton format. Validate bone names, morphs, IK, physics, material conventions and coordinate transforms. Do not assume identical IK or physics behavior between applications.

### 3.7 Pixel art and sprite animation
Pixel art is designed at native resolution:
- Lock canvas scale, palette, cluster sizes and pixel grid.
- Prioritize silhouette, value grouping, readable clusters, selective outlines and controlled dithering.
- Avoid anti-aliased edges and accidental single-pixel noise unless intentional.
- Animate with key poses, timing, arcs, spacing, squash/stretch and onion-skin comparisons.
- Atlas packing must preserve padding, extrusion, pivot, trim metadata, frame duration and stable IDs.
- Provide nearest-neighbor preview and export; use deterministic palette quantization and indexed-color options where appropriate.

### 3.8 Architecture, perspective and CAD
- Architecture starts with site / bounding mass, structural grid, floor heights, bays, openings, roof and circulation.
- Enforce shared vanishing directions and modular dimensions; distinguish structural elements from facade decoration.
- Hard-surface/CAD uses exact units, parametric sketches, constraints, feature history, fillets/chamfers, Boolean operations and tolerance checks.
- Use NURBS / Bezier curves for profiles and sweeps; use mesh conversion only at render/export boundaries.
- Add manufacturing-oriented checks only when the output target requires them; a render mesh is not automatically a valid engineering solid.

### 3.9 Digital coloring and painting
- Separate line art, flats, shadows, highlights, effects and background into editable layers / masks.
- Use palette roles: local color, light, shadow, ambient, accent and material-specific highlight.
- Evaluate grayscale values before hue refinement; control warm/cool shifts and saturation hierarchy.
- Keep texture / normal / roughness / metalness data linear; base-color images use sRGB as required by the target format.
- Support non-destructive masks, gradients, brush stamps, procedural strokes, color ramps and texture projection.
- Use a scene-referred linear workflow for lighting/compositing and an explicit display transform for preview/export.

## 4. Procedural system architecture

### A. Shared scene and geometry
- Versioned `VisualAssetSpec`: seed, units, category, style profile, quality tier, target platform, camera intent and provenance.
- Shared math / transform / curve / mesh utilities; stable coordinate conventions and explicit handedness.
- Primitive and parametric geometry, sweep / loft, subdivision, Boolean, remesh, UV unwrap, tangent generation and mesh validation.
- Geometry budgets by tier; reject NaN/Inf, degenerate triangles, invalid indices, non-manifold output where prohibited and unbounded recursion.

### B. Character authoring
- `CharacterConstructionSpec`: landmarks, proportions, body type, pose, face style, hair design, garment patterns and material assignments.
- Landmark graph -> low-resolution blockout -> surface refinement -> deformation topology -> UV -> bake -> rig -> animation.
- Face and body controls are independent from render style.
- Pose and animation systems consume existing rig / animation library and add validated constraints incrementally.

### C. Materials, lighting and rendering
- Semantic material library: skin, eye, hair, cloth, leather, metal, wood, stone, glass, foliage, water and emissive.
- PBR maps: base color, normal, roughness, metalness, AO and optional height / displacement / transmission / thickness.
- Skin requires subsurface scattering approximation or supported SSS, micro-normal, roughness breakup, realistic specular response and correct thickness / lighting. Never fake skin realism with albedo noise alone.
- Hair requires anisotropic / strand-aware response or a documented approximation on mobile.
- Lighting: HDR environment, area / key-fill-rim, contact shadows, cascaded shadows where available, ambient occlusion, reflections and exposure.
- Offline path tracing is an optional high-quality renderer; real-time mobile rendering uses capability tiers, baked lighting, probes, reduced shadow maps and texture / mesh LOD.
- Color pipeline: linear working space, sRGB texture handling, tone mapping, exposure and explicit output transform. Validate screenshots and exports under known test charts.

### D. Export and interoperability
- GLB/glTF is the preferred portable runtime interchange; retain existing validator and preflight.
- Validate material texture color spaces, tangent basis, UV sets, skin weights, joint indices, animation channels, bounds and texture dimensions.
- Optional import/export adapters for PMX/PMD/VMD/VPD, OBJ, STL and CAD interchange formats must be isolated and license-reviewed.
- Preserve provenance metadata, seed, source spec version and generator version in exported asset metadata.
- The current Node regression harness cannot encode `DataTexture` maps through Three.js `GLTFExporter` because its texture path requires a DOM canvas (`document`). The existing Node GLB test therefore validates the canvas-independent export path separately from PBR-map attachment. Browser-side export of realistic PBR maps remains an explicit acceptance gate; do not claim that textured realistic GLB export is verified until a browser-capable test validates it with Khronos Validator and Mungil preflight.

### 4.1 Implemented semantic humanoid material regions

The realistic and semi-realistic humanoid path now generates four deterministic surface profiles (skin, cloth, hair and metal) and assigns material groups per triangle by comparing interpolated vertex color against the authored semantic palette. Each profile owns independent base-color, tangent-space normal, roughness and metalness DataTextures; base color is sRGB and data maps remain linear. The mobile / hero / cinematic tiers retain bounded 64 / 128 / 192 map sizes. The material groups share one indexed skinned mesh and the existing 29-bone / four-influence contract.

Limitations are explicit: region labels currently derive from metaball vertex colors rather than stable semantic UV masks; this is a coarse material partition, not production-grade anatomical segmentation. Next improvements should add stable region IDs / masks, separate facial and hand geometry, material-specific UV islands, and browser GLB round-trip tests verifying all four materials and textures after export.

## 5. Quality tiers and low-end strategy

| Tier | Purpose | Strategy |
|---|---|---|
| mobile | Android API 21 / low-end devices | low-poly meshes, small textures, baked lighting, hair cards/clumps, limited bones / particles, aggressive LOD |
| hero | desktop / capable mobile | refined topology, 1K–2K textures, normal/AO bakes, better shadows, moderate curves and cloth |
| cinematic | offline / high-end | high-res sculpt, multires baking, dense hair curves, high-resolution maps, SSS, path tracing, high sample counts |

Tier changes must not silently alter semantic identity or break export compatibility. The generator should report chosen budgets and any downgraded capabilities.

## 6. Validation and acceptance gates

Every new generator or material feature must include:
- Determinism: same spec and seed -> byte-stable or tolerance-stable output.
- Input validation: reject invalid dimensions, non-finite values, unsafe counts and invalid topology.
- Geometry: normals, winding, manifold / boundary policy, UV validity, bounds and degeneracy checks.
- Character: joint connectivity, normalized weights, max four influences for the current runtime contract, pose limits, contact and deformation regression.
- Material: correct sRGB / linear contracts, packed-channel semantics, texture disposal and repeatability.
- Rendering: golden-image tests with documented renderer, color transform, camera, light rig and tolerance; compare silhouette, luminance, material response and image error.
- Export: Khronos glTF Validator plus Mungil preflight; round-trip and load tests.
- Performance: CPU time, GPU time, memory, draw calls, triangles, texture bytes and thermal / frame-time budget on API 21 class hardware.
- Security / supply chain: no runtime download of untrusted assets, bounded parser inputs, license/provenance records and fuzz tests for importers.

No photorealistic quality claim is accepted based only on generated noise maps or a single attractive screenshot.

## 7. Phased implementation backlog

### Phase 0 — Preserve and measure existing work
- Run PR #324 tests and CI on exact head.
- Audit all call sites and tests for the canonical drawing, humanoid, PBR, sprite and glTF owners.
- Add baseline golden assets and mobile performance fixtures.
- Record current known gaps; do not merge while required CI is pending or failing.

### Phase 1 — Visual specification and drawing grammar
- Add versioned spec types for camera, style, quality tier, anatomy landmarks, materials and reference provenance.
- Extend constructiveDrawing with face, hands, feet, garment, hair, architecture, perspective and pixel-art construction plans.
- Add deterministic silhouette / proportion / negative-space validation and unit tests.

### Phase 2 — Character shape quality
- Improve head and facial feature geometry; add expression landmarks / blend shapes.
- Add hands and feet with explicit joint / volume construction.
- Improve shoulder, elbow, hip and knee topology / deformation.
- Add pose balance and self-intersection checks.
- Add anatomy regression fixtures for varied body types and camera angles.

### Phase 3 — Hair and clothing
- Add scalp masks, guide curves, strand clustering, hair LOD and deterministic grooming.
- Add garment pattern panels, seam graph, cloth constraints, collision and fold generation.
- Add cloth / hair material presets and mobile approximations.

### Phase 4 — Material and lighting realism
- [x] Add deterministic coarse skin / cloth / hair / metal material groups with independent PBR map profiles. Stable semantic masks / UV islands and facial subregions remain follow-up work.
- Add high-to-low sculpt bake workflow for normal / AO / displacement where supported.
- Add skin, eye, hair, cloth and metal response profiles.
- Add HDR environment, tone mapping, reflection / shadow quality tiers and offline render option.
- Build reference-based material and lighting tests.

### Phase 5 — Art styles and 2D
- Add anime / manga / chibi profile contracts and cel ramps / outlines / screentone.
- Expand sprite engine with palette tools, pixel-cluster diagnostics, frame timing, onion-skin data and atlas metadata.
- Add drawing / painting layer model, masks, perspective guides and export.

### Phase 6 — Architecture, CAD and asset library
- Add modular building grammar, perspective constraints and facade generators.
- Add parametric curves / sketches / dimensions / constraints and exact-unit geometry.
- Add reusable, seeded asset recipes and provenance-aware asset catalog.

### Phase 7 — Interchange, hardening and release
- Add isolated PMX/PMD/VMD/VPD adapters with fixtures and compatibility matrices.
- Run fuzz / malformed-input / resource-exhaustion tests on importers.
- Validate glTF / GLB round trips and API 21 rendering fallback.
- Benchmark mobile / hero / cinematic tiers, then update docs and release notes.

## 8. Curated reference library

The links below are authoritative manuals, specifications or primary project repositories. Read them for workflows and technical constraints; do not copy images, code or bundled assets into MungilEngine without separate license review.

### 3D modeling, sculpting, topology, UV and procedural hair
- Blender Sculpting manual: https://docs.blender.org/manual/en/latest/sculpt_paint/sculpting/index.html
- Blender Multiresolution and high-to-low baking: https://docs.blender.org/manual/en/latest/modeling/modifiers/generate/multiresolution.html
- Blender remeshing and retopology: https://docs.blender.org/manual/en/dev/modeling/meshes/retopology.html
- Blender UV unwrapping: https://docs.blender.org/manual/en/latest/modeling/meshes/uv/unwrapping/introduction.html
- Blender texture painting: https://docs.blender.org/manual/en/latest/sculpt_paint/texture_paint/introduction.html
- Blender Generate Hair Curves: https://docs.blender.org/manual/en/5.0/modeling/geometry_nodes/hair/generation/generate_hair_curves.html
- Blender Geometry Nodes: https://docs.blender.org/manual/en/latest/modeling/geometry_nodes/index.html

### PBR, glTF and rendering
- Khronos glTF 2.0 specification: https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html
- Khronos glTF PBR guide: https://www.khronos.org/gltf/pbr
- Khronos glTF runtime asset delivery: https://www.khronos.org/gltf/
- Three.js resource disposal: https://threejs.org/manual/pages/how-to-dispose-of-objects.html
- OpenColorIO: https://opencolorio.org/
- OpenEXR: https://openexr.com/

### Digital painting, color and perspective
- Krita user manual: https://docs.krita.org/en/user_manual.html
- Krita layers and masks: https://docs.krita.org/en/reference_manual/layers_and_masks.html
- Krita perspective / assistant tools: https://docs.krita.org/en/reference_manual/tools/assistant.html
- Krita color-managed workflow: https://docs.krita.org/en/general_concepts/colors/color_managed_workflow.html
- Krita color mixing: https://docs.krita.org/en/general_concepts/colors/color_mixing.html
- Krita gamut masks: https://docs.krita.org/en/user_manual/gamut_masks.html

### Pixel art and sprite animation
- Aseprite documentation: https://aseprite.org/docs/
- Aseprite workflow: https://aseprite.org/docs/workflow/
- Aseprite animation and onion skinning: https://aseprite.org/docs/animation/

### CAD and architecture
- FreeCAD official site and documentation entry: https://www.freecad.org/
- FreeCAD documentation: https://wiki.freecad.org/Online_Help_Toc
- Open CASCADE Technology: https://dev.opencascade.org/doc/overview/html/
- IfcOpenShell / IFC: https://docs.ifcopenshell.org/

### MMD interoperability
- Blender MMD Tools (PMX/PMD, VMD, VPD import/export): https://github.com/MMD-Blender/blender_mmd_tools
- MMD Tools license and compatibility must be reviewed before code reuse or distribution.

### Drawing and anatomy study sources
- Andrew Loomis, *Drawing the Head and Hands* (proportion / construction study; verify edition and public-domain status before redistributing scans).
- George Bridgman, *Constructive Anatomy* (interlocking masses and planes; use legally obtained editions).
- Glenn Vilppu, figure drawing gesture and construction lessons (study reference; do not reproduce course material).
- Burne Hogarth, *Dynamic Anatomy* (dynamic figure construction; use legally obtained editions).
- Scott Robertson, *How to Draw* (perspective and design drawing; use legally obtained editions).
- James Gurney, *Color and Light* (color / lighting study; use legally obtained editions).

## 9. Reference-image curation policy

For each study image, store a record with:
- subject/category, style, view/camera, pose, lighting and material tags;
- source URL, creator, publication date, license, attribution requirements and retrieval date;
- whether the image is reference-only, redistributable, or approved for training / test use;
- annotations for landmarks, silhouette, value groups, material cues and perspective.

Use public-domain, CC0, or explicitly licensed material for distributable fixtures. A public webpage or a search result is not permission to bundle the image. Do not scrape commercial art sites or redistribute scans of copyrighted books. Prefer procedural test charts and original generated fixtures for automated tests.

## 10. Immediate next implementation sequence

1. Confirm PR #324 exact-head checks and preserve the draft / no-merge gate.
2. Add this design contract to the existing art PR.
3. Extend the existing constructive drawing planner with style-specific plans and tests.
4. [x] Add coarse deterministic skin / cloth / hair / metal PBR groups to the existing skinned humanoid mesh; continue with stable semantic masks and facial subregions.
5. Add high-value character geometry (face, hands, feet) before increasing mesh density.
6. Implement hair guides and garment panels with strict mobile budgets.
7. Add golden render tests and benchmark fixtures before claiming visual quality.


## 11. Visual study plates and image references

These are visual study links, not bundled project assets. Use them to annotate construction principles and build original test fixtures; check copyright and license before redistribution.

- Loomis head construction, sphere / proportion units (Plate 19): https://upload.wikimedia.org/wikipedia/commons/a/a0/Andrew_Loomis%2C_Drawing_the_Head_and_Hands.pdf#page=39
- Loomis face planes and facial feature planes (Plate 32): https://www.alexhays.com/loomis/Andrew%20Loomis%20-%20Drawing%20the%20Head%20and%20Hands.pdf#page=59
- Loomis head variation, ball and plane (Plate 15): https://upload.wikimedia.org/wikipedia/commons/a/a0/Andrew_Loomis%2C_Drawing_the_Head_and_Hands.pdf#page=34
- Loomis head rotation and cross-contour construction: https://emprendedoresartistasycreativos.com/dibujar-rostro-metodo-loomis-el-rostro-y-sus-expresiones-en-el-arte/
- Figure mannequin, joint masses and gesture examples (third-party educational illustration; reference-only): https://aulasdecolores.blogspot.com/2016/
- One-point and two-point architectural perspective construction diagram: https://gridmypic.com/blog/using-grids-to-draw-architecture-accurately
- Procedural hair grooming with Blender Geometry Nodes (visual walkthrough): https://cgboost.kit.com/posts/3d-hair-grooming-using-geometry-nodes-in-blender
- Hair curve generation controls and technical reference: https://docs.blender.org/manual/en/5.0/modeling/geometry_nodes/hair/generation/generate_hair_curves.html
- Fabric drapery fold studies (Pinterest-hosted third-party reference; provenance is not verified, so do not bundle): https://tr.pinterest.com/rrvvyd/kuma%C5%9F-%C3%A7izimi/

For pixel-art reference boards, prefer original Mungil-generated palette, silhouette, cluster-shading and animation fixtures plus the Aseprite workflow documentation above. Avoid treating unsourced Pinterest / reposted images as canonical references.

## 12. Runtime input and allocation contracts

The procedural generators must reject malformed numeric inputs before allocating geometry or raster buffers. This is a correctness and denial-of-service boundary, not merely a developer convenience.

- Humanoid generation requires a string prompt, a safe-integer seed when supplied, and one of the declared quality, art-style and body-type identifiers.
- Pixel raster generation requires a safe-integer seed, frame phase and stylistic salt; canvas dimensions must be finite before clamping to the supported 24–64 pixel range.
- PBR map generation requires finite roughness, metalness, relief and size values; texture dimensions are clamped to 32–256 pixels and seeds must be safe integers.
- Keep all output deterministic for identical accepted inputs. Reject invalid values with stable, domain-specific error codes rather than silently producing empty buffers or undefined quality profiles.
- Add regression tests for NaN, positive / negative infinity, fractional seeds and unsupported enum values. Keep resource disposal explicit for every generated texture, geometry, material and skeleton.
- Preserve Android 5.0 / API 21 constraints: bounded allocations, no dependence on modern browser-only APIs in the CPU generation path, and no high-quality generation on the critical render frame.


## 13. Deterministic creative variation ensemble

The new `src/engine/creativeVariation.ts` planner adds a versioned art-direction layer to the canonical multi-pass generator. It selects independent style, camera, palette, line language, surface technique, composition, lighting, silhouette and detail-density directions from a prompt fingerprint, seed and explicit variation index.

- Same prompt + seed + variation index reproduces the same plan.
- Incrementing variation index cycles each unlocked axis independently; the style catalog covers all 12 registered `ArtStyleId` entries; the selected style ID is carried directly to the rasterizer so styles not representable in the legacy `GenerationContext.ArtStyle` union (such as vector cutout) are not silently collapsed.
- Explicit style requests in the prompt and explicit API style overrides remain locked. The generator maps the selected engine style back into the canonical `GenerationContext`, so the rasterizer receives the same style that the creative brief describes.
- Explicit color words and framing / exclusion constraints are copied into the direction as preservation constraints; creative variation must not rewrite subject identity, requested action, or user constraints.
- The plan is appended to the descriptive prompt and returned from `constructMultiPassContext` for diagnostics and reproducibility.
- `imageForge` now forwards the caller's partial context and exact variation salt into the canonical sprite generator, uses the selected renderer style in cache identity and disables history-dependent repeat avoidance for explicitly salted requests. Repeating the same prompt / seed / salt therefore replays the same image; changing the salt selects a new creative interpretation.
- Runtime validation rejects unsafe seeds, negative / fractional variation indices and unsupported style identifiers. Prompt processing is bounded to 16,384 characters.
- The module reuses the existing `ART_STYLES` registry and does not introduce another rendering owner or external runtime dependency.

The variation index is intentionally explicit: callers that need a new interpretation of the same prompt must supply a new variation salt / index. This preserves reproducibility and avoids pretending that identical fully specified inputs can produce different deterministic outputs. Style diversity is one layer of variation; downstream geometry, pose, hair, garment, material and render passes still require their own semantic implementations and visual regression fixtures.

Acceptance coverage now verifies twelve distinct style selections for twelve consecutive variations, deterministic replay, color preservation, explicit style / camera locks, invalid input rejection, and integration into the canonical multi-pass prompt path. This does not yet constitute proof of photorealistic output quality or completed browser-side PBR GLB export.


## 14. Mungil Language procedural-kernel integration

The canonical procedural pipeline now invokes `src/engine/proceduralKernel.ts` from `constructMultiPassContext`. The bridge deliberately reuses the existing Mungil Language frontend and does not add a generator-specific parser, bytecode ISA, VM, or host ABI.

Execution path:

1. Build a bounded deterministic 3D control-ring program from the effective seed, variation index, point count and radius.
2. Compile the `.mg` source with the existing typed frontend, capability policy, IR verification and optimizer.
3. Execute the compiled program in the canonical MBIN2 register VM under a finite gas budget.
4. Compare VM-emitted 3D points against the Typed IR oracle; fail closed on mismatch or trap.
5. Encode the verified instruction stream with the existing MBIN2 v2 container and checksum.
6. Lower the already-verified optimized Typed IR through the existing WAT backend using Mungil Host ABI v1, avoiding a second parse/typecheck pass. The WAT can be assembled by the existing `wabt` build/test dependency into a deployable `.wasm` binary.

The returned `proceduralKernel` artifact includes source, MBIN2 bytes, WAT source, control points, instruction count, gas use, checksum and an IR/VM parity marker. This is the first executable bridge between creative variation and the Mungil language runtime; it provides deterministic 3D control points, not a complete mesh, skeleton, hair groom, cloth simulation or photorealistic renderer.

Safety and portability:
- Only `spawn3d` and `emit` capabilities are allowed for this kernel.
- Point count is limited to 3–16, radius to 1–64 world units, and VM gas to 1–4096 steps.
- Seeds and variation indices must be safe integers; invalid resource limits fail before compilation.
- MBIN2 is verified by the canonical VM; the WASM backend is compiled with ABI v1.
- MBIN2 v2, Mungil semantics v1, WASM Host ABI v1, and legacy bytecode contracts remain unchanged.
- The bridge is synchronous and CPU-bounded. It does not execute arbitrary user-supplied modules or grant filesystem, network, GPU or native-code capabilities.
- Android API 21 compatibility still requires target-specific Kotlin/NDK/WASM runtime parity and physical-device profiling; this TypeScript integration alone is not device validation.

Regression coverage in `src/engine/proceduralKernel.test.ts` checks deterministic replay, variation, MBIN2 decoding / verification, WAT assembly to valid WASM, WASM-vs-MBIN2 coordinate parity, emitted coordinates and invalid resource limits. Exact-head CI and browser / Android execution remain required before production promotion.
