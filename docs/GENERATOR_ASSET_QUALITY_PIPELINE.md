# MUNGIL Engine — Adaptive Game Asset & Art Pipeline

## Purpose

Make generated and imported assets usable by the actual game runtime, not merely downloadable previews. The pipeline is genre-aware, style-consistent, seed-reproducible, license-aware, validated before binding, and budgeted for Android and desktop targets.

## Reference model: atelier-character.glb

The supplied file is a glTF 2.0 binary with one skinned mesh, 50,772 POSITION vertices, 187,500 indexed vertices (62,500 triangles), one material, three embedded WebP textures, one skin with 29 joints, UVs, normals and joint weights. It contains no animation clips. Its bounds are approximately 0.897 x 1.177 x 0.270 source units. These facts define a useful structural reference, not a verified visual-quality benchmark.

A character asset is considered gameplay-ready only after:
- silhouette, anatomy, proportions, topology and UV review;
- material/texture and color-space validation;
- skeleton hierarchy, rest pose, inverse bind matrices and skin-weight validation;
- animation clip inventory and locomotion/combat coverage;
- scale, forward-axis, root-motion and ground-contact checks;
- LOD, texture memory, draw-call and device-budget checks;
- import into the target runtime and an animation/deformation smoke test.

## Humanoid generation profile

Generate a complete character package rather than a naked mesh:
1. Design brief: role, species, age range (fictional adult where appropriate), body proportions, faction, equipment, silhouette, genre, camera distance and target device.
2. Sculpt/model: primary forms first; secondary forms and costume; tertiary detail only where visible at target camera distance.
3. Retopology: deformation-aware edge flow around shoulders, elbows, wrists, hips, knees, ankles, neck, jaw and fingers; avoid long thin triangles and non-manifold geometry.
4. UV/material: consistent texel density, packed UVs, base color, normal, roughness/metallic and ambient-occlusion channels where supported; use material atlases for mobile.
5. Rig: documented humanoid bone map, neutral rest pose, consistent local axes, normalized skin weights, bounded influences per vertex, stable root/hips and optional facial/hand rig.
6. Animation: idle, locomotion (walk/run/strafe), start/stop/turn, jump/fall/land, attack/combo, hit-react, dodge, block, interact, death and emotes as required by the game brief.
7. Export: GLB 2.0, embedded dependencies, named clips, deterministic scale/orientation, no external URI dependencies for portable runtime delivery.
8. Validation: glTF structural validation plus runtime loading, clip discovery, skeleton mapping, deformation pose checks and mobile performance profile.

Quality tiers are budgets, not claims of equal visual quality:
- Mobile stylized: 8k–25k triangles, 1K texture atlas, 1–2 materials, 30–50 joints.
- Mobile hero HD: 25k–60k triangles, 1K–2K textures, 2–4 materials, 50–80 joints; enable only for balanced/HD device tiers after profiling.
- Desktop cinematic: 60k+ triangles and higher texture/rig budgets; never silently send this tier to low-memory Android.
The supplied model's 62.5k triangles is a source-quality reference; a lower LOD must be generated from the original deformation-aware mesh, not by naïve vertex clustering that destroys joints, UVs, normals or skin weights.

## Asset format contract

| Format | Purpose | Import/runtime rule |
|---|---|---|
| PNG | pixel sprites, UI, alpha textures | validate signature/dimensions; preserve alpha; atlas only compatible assets |
| SVG | scalable UI/icons/vector illustrations | sanitize script, external references, event handlers and foreignObject; rasterize only for runtime paths that need it |
| WEBP | compressed 2D art and texture source | decode dimensions and verify browser/device support; preserve source and derive target variants |
| GLB | portable 3D scene/model | glTF 2.0 preflight; validate buffers/accessors/nodes/skins/materials/animations/extensions |
| OGG | BGM/SFX | validate Ogg container/codec; metadata, duration, loop points, loudness and channel policy; do not treat as generic WAV |
| OBJ | static mesh interchange | parse bounded geometry and convert to GLB for runtime; OBJ cannot carry standard skeletons or animation, and MTL/material support must be handled separately |
| TSCN | Godot text scene/project source | route to scene importer, preserve referenced resources and dependencies; not a texture/model blob and not a standalone runtime asset until project dependency resolution succeeds |

Never wrap raw source bytes in a custom cache packet and label that packet a standards-compliant GLB, PNG, or audio file. MPAK7 is an internal cache/container format; keep original source assets and explicit metadata separate from runtime-ready exports.

## Genre-aware art direction

The prompt compiler must derive an explicit style bible from the game prompt:
- genre + subgenre + camera + target platform + readability distance;
- art movement/reference vocabulary, shape language, line weight, value grouping, material response, lighting, palette, texture frequency and animation timing;
- asset role (hero, enemy, NPC, companion, prop, environment, UI, VFX, BGM, SFX);
- shared world rules (palette, scale, texel density, outline, roughness, light direction, silhouette contrast).

Support distinct art disciplines as separate style families rather than one generic style string:
- drawing/illustration: gesture, contour, construction, perspective, value, composition and focal hierarchy;
- painting: underpainting, value block-in, edge control, color temperature, glazing/washes and brush texture;
- sculpture: primary/secondary/tertiary forms, mass distribution, planes, silhouette and material finish;
- pixel art: grid discipline, limited palette, cluster design, readable silhouette, selective outline, dithering rules and frame-to-frame pixel consistency;
- stylized 3D: sculptural proportions, bevel language, hand-painted or PBR material strategy, controlled roughness and readable normals;
- realistic 3D: anatomy, physically plausible materials, high-frequency detail only where it survives camera distance, calibrated lighting and conservative post-processing.

## Same-prompt diversification

Same prompt must not mean same game look. Derive a stable base seed from the prompt, then expose independent controlled variation dimensions:
- art family, palette family, silhouette grammar, costume/prop motif, environment architecture, lighting/weather, camera framing, VFX language, audio palette and UI composition.
Keep gameplay requirements and character identity constraints fixed while varying art direction. Save the full variation vector and seed with the generated project so reruns are reproducible. Avoid random changes to hitboxes, navigation scale, readability or accessibility unless the user requests gameplay variation.

## Reference discovery and provenance

Search references by the exact asset role, genre, art family, target camera and format. Record source URL, creator, license, attribution, retrieval date, source hash, modifications and generated derivatives. Prefer official format specifications and explicitly licensed packs. Do not infer CC0 from a website's name or from a search result. Do not copy protected characters, logos, distinctive franchise designs or source artwork into generated output.

Reference hubs already present in the engine (Kenney, Quaternius, Poly Pizza, OpenGameArt and Freesound) must be checked asset-by-asset for license and format before a pack is marked reusable.

## Runtime and QA gates

1. File signature and extension agreement; bounded file size, dimensions, node counts and geometry counts.
2. Malware/content safety: reject active SVG content, untrusted remote URIs, malformed archives and unsupported extensions.
3. Structural validation: glTF validator, OBJ parser, scene importer diagnostics, image/audio decoders.
4. Compatibility: correct gameplay slot, MIME, codec, skeleton map, animation names, texture format and platform feature support.
5. Performance: triangle/vertex counts, material count, draw calls, texture residency, audio decode cost and memory budget.
6. Gameplay: load into sandbox, spawn the right entity, play required clips, verify scale/collision/navmesh bounds and audio trigger.
7. Provenance: license/attribution/source hash recorded with the asset.
8. Rollback: preserve previous binding until the new asset passes all gates.

## Research references

- Khronos glTF 2.0 specification: https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html
- Khronos glTF registry: https://registry.khronos.org/glTF/
- Godot supported 3D formats and OBJ limitations: https://docs.godotengine.org/en/stable/tutorials/assets_pipeline/importing_3d_scenes/available_formats.html
- Godot 3D scene import pipeline: https://docs.godotengine.org/en/stable/tutorials/assets_pipeline/importing_3d_scenes/index.html
- Khronos KTX/Basis artist guide: https://github.com/KhronosGroup/3D-Formats-Guidelines/blob/main/KTXArtistGuide.md
- Aseprite animation workflow (frame tags, timing, onion skinning): https://aseprite.org/docs/animation/
- Aseprite sprite-sheet import/export and atlas concepts: https://aseprite.org/docs/sprite-sheet/
- Adobe Mixamo auto-rigging requirements and limitations (bipedal humanoids, neutral pose, clean centered mesh): https://helpx.adobe.com/creative-cloud/faq/mixamo-faq.html
- Kenney licensing FAQ (CC0 applies to assets on its asset pages; verify the individual pack): https://kenney.nl/support
- OpenGameArt license and attribution guidance (license differs per asset): https://opengameart.org/content/faq

These references establish format and workflow constraints; they do not certify third-party asset licenses or guarantee a model's artistic quality.
