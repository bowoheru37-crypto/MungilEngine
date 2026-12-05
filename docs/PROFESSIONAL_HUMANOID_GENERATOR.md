# Professional Humanoid Generator — MUNGIL Engine

## Scope and honest capability boundary

This feature generates an actual, editable, rigged humanoid base mesh in the browser, previews its animation, exports a portable GLB 2.0, validates the exported skin and animation contract, and can bind the resulting GLB directly to the 3D Hero or 3D NPC gameplay slot.

The built-in procedural generator is a stylized production base, not a replacement for a human character artist or a learned high-fidelity text-to-3D model. It also provides a best-effort auto-rig path for a clean, centered, neutral T-pose static biped GLB, using four nearest bone-segment weights. This is a starting rig that must be deformation-reviewed; it does not repair topology or infer arbitrary source poses. It does not synthesize pore-level skin, production facial blendshapes, groomed hair strands, cloth simulation, hand-authored deformation loops or photoreal texture maps. The UI states this explicitly. A future remote text/image-to-3D provider can be added behind a secure server-side adapter without putting provider credentials in the browser.

## Output contract

- GLB 2.0 binary with a single skinned body mesh, PBR materials and embedded data.
- 29 named humanoid joints with a stable root/hips/spine/chest/neck/head, bilateral arm and leg chains, feet, toes and proximal hand digits.
- Four skinning influences per vertex, finite non-negative weights normalized to 1, valid joint indices.
- Named clips: Idle, Walk, Run, StrafeLeft, StrafeRight, Start, Stop, Turn, Jump, Fall, Land, Attack, AttackCombo, HitReact, Dodge, Block, Interact, Death and EmoteWave. Imported clips can be retargeted and appended under a Retargeted_ prefix.
- T-pose rest pose, Y-up, +Z forward, character centered at origin, target height approximately 1.85 units.
- Deterministic prompt + seed output; seed, art family and quality tier recorded in glTF extras.
- Mobile, Hero and Cinematic geometry tiers; quality tiers control mesh tessellation and are not claims of photorealistic fidelity.
- A LOD-set builder emits matched LOD0 (Cinematic), LOD1 (Hero) and LOD2 (Mobile) variants with identical bone names and clip contracts. They are exported as separate GLB files for an engine-side LOD selector.
- Export gate checks Khronos-compatible GLB structure, skin joint count, inverse bind matrices and animation clip inventory before the file is accepted.

## Geometry and rigging workflow

1. Resolve a bounded prompt and stable seed; choose body proportions, style family and geometry tier.
2. Build the 29-joint hierarchy in a neutral T-pose.
3. Construct a smooth metaball isosurface that blends the torso, neck, limbs and hands into one continuous indexed surface; vertex colors keep costume and skin regions in one PBR material.
4. Assign region-aware two-bone blend weights at torso and limb transitions; normalize and clamp to four influences.
5. Bind the skin to inverse bind matrices generated from the rest-pose skeleton.
6. Build reusable named action clips using quaternion and translation keyframe tracks.
7. Validate vertex attributes, finite values, weight sums, joint indices, bone names, clip names and triangle bounds.
8. Export with Three.js GLTFExporter, run glTF preflight, then independently verify that the GLB contains a skin, the expected 29 joints, inverse bind matrices and every required clip.
9. Bind only after successful validation through the existing Live Asset Bridge; preserve the existing asset binding if generation or export fails.
10. Optional static-mesh auto-rig: accept a clean neutral T-pose GLB, normalize its bounds, map vertices to the nearest four bone segments, normalize weights and run the same skeleton/clip validation.

## Device profiles

- Mobile: lower sphere/cylinder tessellation, intended for low-entry Android/WebGL.
- Hero: balanced detail for the principal playable character.
- Cinematic: highest built-in procedural tessellation; not automatically recommended for low-memory devices.

The generator exposes the triangle count so a later runtime profile can reject or downshift assets according to measured device capability. It does not run destructive vertex clustering on a skinned mesh: simplification must preserve JOINTS/WEIGHTS, UVs, normals, morph targets and animation.

## Interchange and retargeting

Khronos glTF skinning uses JOINTS_n and WEIGHTS_n vertex attributes and a skin.joints array. The order of skin joints must match inverse-bind matrices. Animation channels target node transforms and morph target weights; runtime playback behavior is chosen by the host engine.

Godot's SkeletonProfileHumanoid retargeting expects a neutral T-pose, +Z forward, Y-up, consistent bone rest orientation and common bone names. The generated skeleton uses these axis and naming conventions to improve import/retarget compatibility. Different rest poses or bone-roll conventions still require importer-side correction.

## Reference material

- Khronos glTF 2.0 specification — skin, JOINTS/WEIGHTS, inverse bind matrices, animation channels: https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html
- Khronos glTF Validator — official binary, accessor, skinning, animation and embedded-resource validation; npm API is used in automated tests: https://github.com/KhronosGroup/glTF-Validator
- Khronos glTF Sample Assets — reference and regression assets for skins, animation, PBR and GLB interoperability; inspect each model's own license before reuse: https://github.com/KhronosGroup/glTF-Sample-Assets
- VRM 1.0 humanoid bone assignment — additional standardized humanoid mapping reference (not exported as VRM by this generator): https://github.com/vrm-c/vrm-specification/blob/master/specification/VRMC_vrm-1.0/humanoid.md
- Khronos glTF skinning rules — joint/weight attributes, four influences per set, non-negative normalized weights and inverse bind matrices: https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html
- Three.js MarchingCubes — smooth isosurface generation for connected organic forms: https://threejs.org/docs/pages/MarchingCubes.html
- Three.js BufferGeometryUtils.mergeVertices — weld duplicate vertices while preserving geometry attributes: https://threejs.org/docs/pages/module-BufferGeometryUtils.html
- Three.js GLTFExporter — GLB binary export, skinned meshes, animations: https://threejs.org/docs/pages/GLTFExporter.html
- Three.js SkinnedMesh — binding and skinning API: https://threejs.org/docs/pages/SkinnedMesh.html
- Three.js Skeleton — bones and inverse bind matrices: https://threejs.org/docs/pages/Skeleton.html
- Three.js SkeletonUtils.retargetClip — humanoid animation retargeting between compatible skeletons: https://threejs.org/docs/pages/module-SkeletonUtils.html
- Blender Armature modifier — bone-driven mesh deformation: https://docs.blender.org/manual/en/latest/modeling/modifiers/deform/armature.html
- Blender vertex weights — normalized deform groups and influence weights: https://docs.blender.org/manual/en/latest/modeling/meshes/properties/vertex_groups/vertex_weights.html
- Blender retopology — deformation-aware edge flow; generic voxel remesh is not final character topology: https://docs.blender.org/manual/en/latest/modeling/meshes/retopology.html
- Blender skinning and vertex group normalization — weight-based deformation and normalized influence sets: https://docs.blender.org/manual/en/latest/modeling/meshes/properties/vertex_groups/vertex_weights.html
- Godot 4 retargeting — BoneMap, SkeletonProfileHumanoid, rest pose, T-pose, +Z forward and Y-up: https://docs.godotengine.org/en/latest/tutorials/assets_pipeline/retargeting_3d_skeletons.html
- Adobe Mixamo FAQ — bipedal humanoid auto-rigging prerequisites and limitations: https://helpx.adobe.com/creative-cloud/faq/mixamo-faq.html

## QA matrix

| Gate | Required result |
|---|---|
| Determinism | Same prompt, seed and options produce identical topology counts and metadata |
| Skeleton | Exactly 29 unique bones with expected hierarchy and stable names |
| Skin | JOINTS_0/WEIGHTS_0, four influences max, finite weights, normalized sums |
| Bind pose | T-pose, Y-up, +Z forward, centered origin |
| Animation | All the required named gameplay clip set export |
| GLB | glTF 2.0 binary; self-contained buffers; skin and inverse bind matrices |
| Runtime | GLTFLoader loads the export, finds 29 skin joints and discovers all clips |
| Auto-rig | Static neutral humanoid GLB accepted; invalid proportions or missing geometry rejected |
| LOD | LOD0 triangle count > LOD1 > LOD2; bone maps and animation names remain identical |
| Gameplay | Existing live asset bridge binds to 3D Hero or 3D NPC only after validation |
| Failure safety | Failed generation/export never overwrites an existing gameplay slot |
