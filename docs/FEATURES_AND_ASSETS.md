# Features, AI, Gameplay and Asset Pipeline

This document separates current foundations from incomplete integrations. A panel, importer or contract does not prove that every backend or target platform is production-ready.

## 1. Game creation workflow

The intended authoring path is:

    Prompt -> Concept Analysis -> Game Spec -> Scene Blueprint
           -> Asset Plan -> Asset Generation/Import -> Gameplay
           -> Build -> Run -> QA -> Profile -> Repair -> Export

Each stage has an editable, versioned input/output contract. Unsupported engine capabilities must be surfaced rather than silently faked or substituted. Generated plans and model responses do not directly execute code or mutate authoritative game state.

## 2. Prompt intelligence and AI providers

### Deterministic Tier 0

- Bilingual Indonesian/English heuristic analysis identifies game, character and hybrid intent.
- It extracts explicit genres, mechanics, visual styles, dimensions, platform, offline/online and frame-rate constraints.
- ConceptAnalysis records prompt provenance/checksum, detected signals, ambiguities, conflicts, warnings and missing information.
- Prompt bounds and Unicode normalization are applied before analysis.
- P9.2 adapters map only explicit compatible values to GameSpec, GenerationContext, humanoid options and asset-request hints. An explicit user action applies proposals; ambiguous or conflicting hints do not overwrite settings.
- This is deterministic heuristics, not a general LLM or guaranteed semantic understanding.

### Optional inference

- LocalAiCore and bounded retrieval remain available without network/model weights.
- LM Studio and llama.cpp-compatible services are optional HTTP providers; the app does not bundle model weights or start a desktop model server in the current documented integration.
- A configured provider must pass a real capability probe and bounded warm-up. Settings alone do not mean READY.
- Cloud providers are opt-in; no silent paid-provider fallback.
- Model output is untrusted. It can propose structured project changes but cannot execute commands, access secrets or bypass authorization.

### Multimedia generation

Provider-neutral contracts cover image, video and audio job types, model selection, prompt/reference inputs, job status and cancellation/retry where supported. Provider credentials belong in a secure backend, never in Android APK or browser bundles. Android client adapters and Studio panels do not establish that every provider, media-byte download, gallery, asset-manager handoff or local inference backend is complete.

## 3. Game systems and NPCs

- UniversalMovementEngine provides typed states for locomotion, airborne movement, combat, skills, AI, reactions and other supported actions. It runs on fixed ticks; hitbox/invulnerability values are signals, while the owning game performs collision and damage.
- Enemy AI uses deterministic role-driven states and feeds the shared movement controller. The viewport/world retains authority over position, collision, damage, invulnerability and wave lifecycle.
- NPC authoring/planning, local intent generation and world-command dispatch are distinct layers. The bounded world bridge validates intents and queues commands, but the receiving world system must still authorize and apply them.
- Navigation includes a deterministic bounded 3D XZ grid A* foundation. It is not polygon-navmesh generation and requires the owning world to supply walkability.
- NPC world queue defaults to a fixed capacity of 128, maximum 1,024; dispatch is bounded per update. Navigation, inventory, quests, combat, animation and long-term relationship persistence must not be inferred as complete from the intent bridge alone.

## 4. Humanoid and 3D character pipeline

The procedural humanoid generator produces an editable stylized skinned base model with a stable 29-joint rig, four normalized skin influences per vertex, named animation clips, deterministic seed metadata, GLB 2.0 export and Mobile/Hero/Cinematic geometry tiers. LOD variants share bone and clip naming contracts.

The generator is a production-oriented stylized foundation, not a photoreal text-to-3D system. Topology, deformation, imported clip compatibility, rig retargeting and target-device render quality still require validation. The KayKit import path validates archive/GLB metadata and inventories clips; a clip inventory alone does not prove gameplay-ready retargeted animation.

## 4A. Universal procedural character and animation library

The humanoid pipeline reuses the existing procedural mesh generator, canonical 29-bone rig, four-influence normalized skinning, GLB exporter, auto-rigging and retargeting path. It adds a deterministic 43-profile animation catalogue inspired by the action coverage categories of the user-supplied Universal Animation Library; no source mesh or animation keyframe data is embedded or copied.

### Procedural animation catalogue

The 43 generated action names are: A_TPose, Crouch_Fwd_Loop, Crouch_Idle_Loop, Dance_Loop, Death01, Driving_Loop, Fixing_Kneeling, Hit_Chest, Hit_Head, Idle_Loop, Idle_Talking_Loop, Idle_Torch_Loop, Interact, Jog_Fwd_Loop, Jump_Land, Jump_Loop, Jump_Start, PickUp_Table, Pistol_Aim_Down, Pistol_Aim_Neutral, Pistol_Aim_Up, Pistol_Idle_Loop, Pistol_Reload, Pistol_Shoot, Punch_Cross, Punch_Jab, Push_Loop, Roll, Sitting_Enter, Sitting_Exit, Sitting_Idle_Loop, Sitting_Talking_Loop, Spell_Simple_Enter, Spell_Simple_Exit, Spell_Simple_Idle_Loop, Spell_Simple_Shoot, Sprint_Loop, Swim_Fwd_Loop, Swim_Idle_Loop, Sword_Attack, Sword_Idle, Walk_Formal_Loop and Walk_Loop. These are synthesized procedural motions, not captured or retargeted copies of the source pack's animation curves.

The generator retains the existing 19 gameplay clips and exposes all 43 library profiles. The profile named `Interact` is already represented by the existing gameplay clip, so name-collision filtering adds 42 new clips for 61 distinct clips total. Motion families include idle/breathing, gait cycles, crouch, jump, attack, hit reaction, death, gesture, swim, sit, kneel, dance, roll, spell, aim, interaction, pickup, driving and push.

### Procedural motion algorithm

- Looping motion uses periodic joint curves: `theta(t) = A sin(2 pi f t + phase)`.
- One-shot actions use bounded envelopes and smoothstep transitions to shape anticipation, action and recovery.
- Joint rotations are emitted as normalized quaternions; position tracks are emitted only for joints that require translation.
- The sample rate is bounded to 12–60 FPS, clip duration is bounded by the catalogue, and generated tracks use strictly increasing timestamps.
- A stable hash of the requested seed and clip name supplies small deterministic phase/amplitude variation.
- Root motion is opt-in. When enabled, supported locomotion profiles add a `Root.position` translation track and metadata; the default remains in-place. A runtime consumer must extract/accumulate the exported root delta and apply it to the owning gameplay transform; the generator does not silently move gameplay entities.
- Every clip records generator, family, loop, FPS, seed and root-motion metadata in clip user data.

### Import, retarget and interoperability

The existing animated-GLB import action remains the external animation ingestion route. It inspects the source GLB, maps Mixamo-style and Quaternius snake_case/suffix-side humanoid aliases (including root, pelvis, spine_01–03, upperarm_l/r, thigh_l/r and finger proximal joints), retargets clips onto the canonical rig, restores source/target poses after retargeting, validates the result, and exports through the existing GLB pipeline. The supplied reference pack has 65 joints, while the MungilEngine generated rig has 29; retargeting is therefore a semantic bone mapping, not a joint-index copy. The imported package's Standard and Root Motion GLBs remain separate source variants.

### Acceptance and known boundaries

- Generated output contains 29 bones, four normalized influences per vertex, 19 existing gameplay clips plus 42 additional procedural library clips (43 profiles, with Interact reusing the existing clip), and a valid GLB 2.0 skin.
- Root-motion and in-place output are independently testable; in-place is the default. Exporting a root-motion track is not equivalent to runtime root-motion application.
- The animation curves are procedural starter motions, not motion-capture quality. Fine finger articulation, contact-aware foot locking, terrain adaptation, motion matching, full-body IK, cloth/weapon contact and photoreal deformation remain future quality stages.
- The source package is CC0 1.0 according to its included License.txt. MungilEngine does not redistribute its model or source keyframes as part of this procedural generator.

## 5. Asset formats and import policy

| Format | Role | Policy |
|---|---|---|
| PNG / JPEG / WebP / AVIF | Raster art, textures and previews | Verify signature and dimensions; preserve alpha/color-space semantics |
| SVG | Vector UI/art | Sanitize active content and external references; never inject arbitrary SVG as trusted markup |
| GLB | Portable 3D scene/model | Validate GLB/glTF structure, buffers, accessors, nodes, skins, materials, animations and embedded-resource policy |
| glTF JSON | Interchange | External sidecars are not accepted by the byte-based preview path |
| OBJ / MTL | Static mesh interchange | Bounded parsing; material sidecar handling is separate; no standard skeleton/animation |
| WAV / OGG / MP3 / M4A | Audio | Signature/codec and metadata checks; bound duration, channels and decoded bytes |
| TSCN and engine project formats | External-engine project sources | Preserve dependency graph and provenance; project-level import is not the same as a single mesh import |
| Shader/VFX/particle/project scripts | Opaque or specialized sources | Retain for download/reference where supported; do not execute arbitrary imported code |

Every usable asset should carry source hash, type, dimensions, license, provenance, validation state and target-budget metadata. Runtime binding happens only after compatibility and resource checks pass.

## 6. Asset Workshop — merged in PR #133

The browser Studio now includes a local asset workshop:

- Select a ZIP file and inspect its bounded entries in memory; no server filesystem extraction is performed.
- Preview supported embedded GLB 2.0 models and inspect mesh/vertex/triangle/material/animation/bounds metadata.
- Preview supported raster images and audio after signature checks.
- Select original asset bytes for individual download or deterministic ZIP export.
- Existing asset paths, glTF preflight/loader and resource-disposal utilities are reused; the workshop does not introduce a parallel asset registry.

### ZIP acceptance profile

| Limit | Standard browser profile | Low-memory device profile |
|---|---:|---:|
| Compressed archive | 48 MiB | 24 MiB |
| Entries, including directories | 256 | 128 |
| Expanded file | 24 MiB | 16 MiB |
| Total expanded bytes | 64 MiB | 32 MiB |
| Compression ratio | 120:1 | 120:1 |

The low-memory profile applies when browser-reported device memory is at most 2 GiB. The existing 32 MiB glTF preflight ceiling applies to previews.

Supported ZIP profile is single-disk STORE or raw DEFLATE, UTF-8 entry names, optional standard data descriptor. ZIP64, multi-disk, encryption, unsupported methods/flags, malformed/overlapping records and special unsafe entries are rejected. Central and local headers must agree; decompressed size and CRC-32 are checked. Entries are normalized and checked for traversal, duplicate/case collisions, symlinks, Windows device names, stream/drive separators and reparse-point attributes. Decompression is sequential and bounded.

Export writes selected original files only, sorted deterministically, with fixed DOS-epoch timestamps and CRC-32. It does not copy hidden local files or source-archive metadata.

### Important limits

- ZIP64, multi-disk, encryption, Deflate64, BZIP2, Zstandard and other codecs are unsupported.
- GLB 2.0 is previewed; standalone glTF with external sidecars is deliberately not previewed.
- Imported clips are inventoried but are not played in the workshop.
- OBJ/FBX/MTL, shader/VFX graphs and unknown file types may remain opaque downloadable assets; they are not parsed or executed.
- This is not a malware scanner or sandbox for arbitrary downloads.
- Browser import is local-only. Backend upload/storage, Android-native ZIP intake and device-specific thermal/memory acceptance remain separate tasks.

## 7. Current feature maturity

| Area | Maturity | Remaining proof |
|---|---|---|
| Browser Studio and PWA | Implemented foundation | Browser matrix, offline update/rollback and project lifecycle acceptance |
| Prompt analysis and P9 adapters | Implemented bounded heuristic scope | Confidence calibration, larger language corpus and backend request integration |
| Game blueprint and asset routing | Partial | End-to-end generation, provenance and export scenarios |
| Humanoid GLB generation | Implemented stylized base | Deformation review, retarget corpus and physical-device profiling |
| Movement and enemy AI | Implemented in documented browser scope | Cross-platform replay and full NPC-world authority integration |
| 3D renderer | Partial | WebGL2 and Android parity, texture-backed materials, shader/material pipeline, GPU timings |
| Android GLES3 | Bounded primitive slice | Physical device soak, broad scene/material support and renderer recovery |
| Audio | Bounded playback/mixer foundations | Persistent mixer lifecycle, underruns, focus, routing and sample-clock timing |
| Asset Workshop | ZIP/GLB/media preview and deterministic export merged | Browser/WebView smoke and low-memory Android validation |
| External project and console ISO analysis | Open PR #137 | Merge, archive/format-specific tests, licensed/vendor format handling |
| Local LLM on Android | Optional server-client foundation | Reproducible native packaging/lifecycle, model distribution and device benchmarks |
| Console support | Planned | Licensed SDK, devkit, platform adapter and certification evidence |


## 8. Extended world and game-engine scope

The dependency-ordered 11-layer target (world foundation, assets, simulation, rendering, character/animation, AI/gameplay, audio, interaction, networking/persistence, editor tools and accessibility) is maintained in the [canonical roadmap](ROADMAP_AND_STATUS.md). That document also records the difference between aspirational high-end capabilities and the tested mobile baseline. Keep this feature catalog focused on implemented workflow and subsystem boundaries; do not duplicate the full roadmap inventory here.
