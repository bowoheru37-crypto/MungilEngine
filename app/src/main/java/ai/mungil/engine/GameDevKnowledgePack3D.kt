package ai.mungil.engine

/**
 * Offline-first game-development knowledge pack, expanded from its original
 * 3D focus to shared prompt, image, character, scene, audio, source-code, UI,
 * and local-AI production skills.
 *
 * Entries are original concise summaries and executable workflow guidance, not
 * copied third-party documentation. Source URLs are provenance pointers for
 * developers when network access is available. No network request is made here.
 */
object GameDevKnowledgePack3D {
    const val VERSION = "1.1.0"

    private const val LICENSE = "Original MUNGIL summary; see source URL for upstream terms"

    private fun ref(
        id: String,
        domain: String,
        title: String,
        body: String,
        source: String,
        vararg tags: String
    ) = KnowledgeRecord(
        id = id,
        domain = domain,
        title = title,
        body = body,
        source = source,
        license = LICENSE,
        version = VERSION,
        tags = tags.toSet()
    )

    /** Curated, compact records loaded without model weights or network access. */
    val records: List<KnowledgeRecord> = listOf(
        ref("3d-pipeline", "architecture", "3D game production pipeline",
            "Translate the player-facing goal into a GameSpec3D, then validate platform budgets, scene graph, asset manifest, materials, gameplay systems, and test plan. Build in dependency order: specification, greybox, controls and camera, gameplay loop, collision, lighting, audio, optimization, packaging. Keep authoring/import work off the frame loop. Every generated artifact needs a stable id, version, provenance, bounds, and validation state.",
            "MUNGIL original workflow", "3d", "pipeline", "workflow", "gdd", "architecture", "game design"),
        ref("3d-render-frame", "rendering", "Frame lifecycle and render thread",
            "Use a fixed simulation tick and a separately paced render loop. Collect bounded render commands, validate handles, update camera matrices, submit batches, and always close the backend frame in finally. Do not allocate, parse files, decode images, compile shaders, run AI inference, wait on network, or block on locks in the frame path. Keep GPU calls on the owning graphics-context thread.",
            "MUNGIL original workflow", "renderer", "frame", "render thread", "allocation", "batching"),
        ref("3d-mesh", "assets", "Mesh and index-buffer authoring",
            "Prefer indexed geometry and shared vertices. Validate vertex layout, stride, finite positions, index type, index count, index bounds, and total byte length before upload. Use 16-bit indices where the vertex range permits; split larger meshes into bounded chunks. Quantization requires explicit per-attribute scale and bias metadata before decoding. Never infer quantized semantics from raw bytes.",
            "MGB3/MSH1 design; https://www.khronos.org/gltf/", "mesh", "vertex", "index", "msh1", "quantized", "gltf"),
        ref("3d-gltf", "assets", "glTF interchange workflow",
            "Use glTF 2.0 as a practical interchange format for scenes, nodes, meshes, materials, skins, and animation. Validate external buffer and image references, MIME types, byte ranges, accessor alignment, component types, and resource limits before import. Convert accepted data into MUNGIL's bounded runtime representation; do not make the runtime depend on arbitrary authoring-time JSON parsing.",
            "https://www.khronos.org/gltf/", "gltf", "gltf2", "import", "scene", "mesh", "animation"),
        ref("3d-material", "rendering", "Material and shader parameter design",
            "Separate immutable material descriptors from mutable per-instance parameters. Define a small typed parameter set: scalar, vec2, vec3, vec4, and validated texture handles. Give every shader interface a version and explicit required/optional fields. Validate parameter type, finite numeric values, texture state, and capacity before a frame starts. Group draws by compatible pipeline, material, and mesh; avoid sorting allocations in the frame loop.",
            "https://registry.khronos.org/OpenGL/specs/es/3.0/es_spec_3.0.pdf ; https://developer.mozilla.org/en-US/docs/Web/API/WebGL2RenderingContext", "material", "shader", "uniform", "texture", "gles3", "webgl2"),
        ref("3d-webgl2", "platform", "WebGL 2 portability",
            "Target WebGL 2 with GLSL ES 3.00 semantics and explicit capability checks. Treat context loss as a recoverable lifecycle event: stop submissions, invalidate GPU handles, retain CPU asset metadata, recreate programs and buffers after restoration, then resume. Avoid assuming desktop extensions or maximum texture sizes. Test on real mobile browsers as well as desktop browsers.",
            "https://developer.mozilla.org/en-US/docs/Web/API/WebGL2RenderingContext", "webgl2", "browser", "context lost", "gles", "portability"),
        ref("3d-android-gles", "platform", "Android OpenGL ES lifecycle",
            "Create and use GL resources only while the EGL context is current. Handle surface recreation and context loss explicitly. Query GLES version, extensions, texture limits, vertex attributes, and index support at runtime. Keep a CPU-side resource description so GPU objects can be rebuilt. Prefer GLES 3.0 baseline features and gate optional capabilities.",
            "https://developer.android.com/develop/ui/views/graphics/opengl/about-opengl", "android", "opengl es", "gles3", "egl", "context"),
        ref("3d-texture", "assets", "Texture formats and memory budgets",
            "Track texture dimensions, mip levels, format, estimated GPU bytes, and compression support before upload. Use mipmaps for minified 3D surfaces where beneficial. Prefer GPU block-compressed formats only after querying device support; ASTC and ETC2 availability varies by hardware. Provide a smaller fallback and enforce per-platform texture budgets. KTX2 is a useful container for GPU-ready texture payloads.",
            "https://www.khronos.org/ktx/ ; https://registry.khronos.org/OpenGL/extensions/KHR/KHR_texture_compression_astc_ldr.txt", "texture", "ktx2", "astc", "etc2", "mipmap", "memory"),
        ref("3d-mesh-opt", "optimization", "Mesh optimization and LOD",
            "Run vertex-cache, overdraw, and vertex-fetch optimization during offline asset cooking, not during gameplay. Generate multiple levels of detail for large or distant meshes and choose them using projected screen size with hysteresis. Preserve material boundaries and animation compatibility. Measure visual error and GPU time on target devices.",
            "MUNGIL Engine Core Spec", "mesh", "lod", "vertex cache", "overdraw", "optimization"),
        ref("3d-physics", "gameplay", "Real-time physics integration",
            "Use fixed-step simulation with an accumulator and a capped catch-up count. Separate collision shapes from render meshes; prefer simple primitives or convex shapes for dynamic bodies and static triangle meshes for fixed environments. Apply collision layers and masks to avoid unnecessary pairs. Never let an unbounded catch-up loop stall rendering. Keep physics simulation deterministic and bounded inside Mungil Core.",
            "MUNGIL Engine Core Spec", "physics", "collision", "fixed timestep", "broadphase", "collider"),
        ref("3d-lighting", "rendering", "Mobile lighting strategy",
            "Start with one directional light, baked or precomputed indirect lighting, and a small number of local lights. Use shadow maps selectively with bounded resolution and update frequency. Prefer clustered or tiled light selection only when profiling shows a need. Add tone mapping and color-space handling consistently. Expose quality tiers that reduce shadow distance, cascades, light count, and post effects before frame time becomes unstable.",
            "MUNGIL Engine Core Spec", "lighting", "shadow", "pbr", "shading", "mobile"),
        ref("3d-audio", "audio", "3D spatial audio",
            "Keep audio decode and asset loading on workers. Use a bounded voice pool, distance attenuation, listener orientation, and priority-based voice stealing. Avoid creating a new audio source for every frame. Compress long music streams appropriately and keep short sound effects ready in memory within a strict budget. Provide a non-spatial fallback on constrained platforms.",
            "https://developer.android.com/ndk/guides/audio", "audio", "spatial", "voice pool", "streaming", "sfx"),
        ref("3d-performance", "optimization", "Low-resource performance budgets",
            "Set budgets before content production: frame time, CPU time, GPU time, memory, draw calls, texture bytes, mesh bytes, audio voices, and network bytes. Use fixed-capacity queues and pools, reuse arrays, avoid per-frame allocations, and cap entities and catch-up steps. Sample frame time with an EMA and use hysteresis for quality changes. Reduce quality in stages under thermal pressure; never run AI inference in the game loop.",
            "MUNGIL mobile performance doctrine", "performance", "low end", "android", "thermal", "memory", "fps", "draw calls"),
        ref("3d-thermal", "platform", "Android thermal adaptation",
            "Observe platform thermal status outside the render hot path and feed a small state into the quality governor. Escalate reductions quickly under serious thermal pressure; recover slowly after sustained cool conditions. Reduce GPU-heavy effects, shadow updates, render scale, and background work before disabling essential gameplay. Do not poll expensive system services every frame.",
            "https://developer.android.com/games/optimize/adpf", "thermal", "adpf", "android", "power", "governor"),
        ref("3d-network", "network", "Efficient multiplayer and asset networking",
            "Keep authoritative simulation state separate from presentation state. Use compact versioned messages, bounded packet sizes, sequence numbers, timestamps, and explicit validation. Interpolate remote snapshots; predict only local input where appropriate. Batch small updates, avoid sending unchanged state, compress only when measured savings exceed CPU cost, and never block the frame waiting for network. Validate all downloaded assets before they enter the runtime.",
            "MUNGIL original guidance", "network", "multiplayer", "replication", "bandwidth", "serialization"),
        ref("3d-security", "security", "Asset and project import security",
            "Treat project files, archives, model output, plugins, and network messages as untrusted. Enforce size and count limits before allocation, canonicalize paths, reject traversal and duplicate identifiers, validate MIME and magic bytes, check checksums, and use allowlisted formats. Keep model-generated code and scripts in a restricted validation stage; do not execute arbitrary generated code during import.",
            "MUNGIL original guidance", "security", "validation", "asset import", "sandbox", "zip"),
        ref("skill-game-spec", "skill", "Skill: create a bounded 3D game specification",
            "Input: user game idea and target devices. Output: a concise GameSpec3D with genre, camera, controls, core loop, entities, physics needs, art direction, audio, levels, platform targets, and measurable budgets. Method: extract explicit facts, label assumptions, ask only for blockers, select an eco/standard/high profile, and validate every numeric limit. Do not promise features unsupported by current engine APIs.",
            "MUNGIL built-in skill v1", "skill", "gdd", "game spec", "prompt", "3d"),
        ref("skill-scene", "skill", "Skill: build a 3D scene blueprint",
            "Input: validated game specification. Output: node hierarchy, transforms, camera, lights, collision proxies, spawn points, and asset references. Method: build parent-before-child, use stable IDs, reject cycles, keep hierarchy depth and node count bounded, separate visual meshes from collision shapes, and include a fallback greybox for missing assets. Validate world bounds and transforms before serialization.",
            "MUNGIL built-in skill v1", "skill", "scene graph", "hierarchy", "transform", "camera"),
        ref("skill-assets", "skill", "Skill: prepare and validate 3D assets",
            "Input: asset manifest and source files. Output: import report plus bounded runtime assets. Method: inspect format, provenance, license, dimensions, vertex/index counts, texture bytes, animation tracks, and dependencies; reject unsupported compression or malformed payloads; generate LOD and collision proxies offline; preserve source metadata and content hashes. Never upload GPU resources from an asset worker.",
            "MUNGIL built-in skill v1", "skill", "asset pipeline", "mesh", "texture", "gltf", "import"),
        ref("skill-render", "skill", "Skill: implement a renderer feature safely",
            "Input: renderer requirement and current interfaces. Output: backend-neutral contract, bounded implementation, tests, and documentation. Method: inspect existing APIs first; preserve 2D compatibility; define capacity and failure behavior; keep GPU ownership on the render thread; add fake-backend tests for batching, invalid handles, context loss, and cleanup; do not claim GLES/WebGL support until a real backend is implemented and exercised.",
            "MUNGIL built-in skill v1", "skill", "renderer", "shader", "backend", "testing"),
        ref("skill-optimize", "skill", "Skill: profile and optimize a 3D game",
            "Input: reproducible scene, device profile, and target frame rate. Output: baseline, bottleneck diagnosis, prioritized changes, and before/after measurements. Method: measure CPU and GPU separately, capture memory and thermal state, reproduce on a low-end Android device and desktop/browser, change one major variable at a time, and rerun the same workload. Prefer content and algorithm improvements before increasing hardware requirements.",
            "MUNGIL built-in skill v1", "skill", "profiling", "optimization", "benchmark", "qa"),
        ref("skill-qa", "skill", "Skill: quality gate a generated 3D project",
            "Input: source project, asset manifest, target profile. Output: pass/fail report with reproducible evidence. Gate: schema and reference validation, scene graph integrity, resource budgets, build, unit tests, runtime smoke test, context-loss recovery, input and pause/resume, thermal fallback, and package size. Block export on fatal validation or build errors. Clearly distinguish simulated tests from real-device tests.",
            "MUNGIL built-in skill v1", "skill", "qa", "ci", "build", "validation", "release")
,
        ref("npc-architecture", "npc-ai", "Deterministic NPC runtime architecture",
            "Separate perception, decision, intent, navigation, animation, and dialogue. Perception supplies bounded facts from the world; the decision layer selects an action at a low fixed cadence; navigation and animation execute that intent. Use deterministic rules and utility scores as the baseline, fixed memory capacity, stable IDs, and a strict per-tick decision budget. Optional local language-model inference runs asynchronously and may suggest dialogue, never directly mutate world state or block gameplay.",
            "MUNGIL NPC runtime design", "npc", "agent", "behavior", "utility ai", "memory", "runtime"),
        ref("npc-personality", "npc-ai", "NPC personality, traits and goals",
            "Represent personality with bounded numeric traits such as bravery, curiosity, sociability, aggression, loyalty, caution, greed and humor. Combine these with named special traits and goals to influence action utilities, risk tolerance, social distance, schedules and dialogue style. Keep traits data-driven and serializable. Validate ranges, counts and identifiers; do not encode personality as unbounded prompt text.",
            "MUNGIL NPC runtime design", "npc", "personality", "traits", "goals", "character"),
        ref("npc-dialogue", "npc-ai", "Safe local NPC dialogue generation",
            "Build a small prompt context from the NPC profile, current intent, mood, and recent memory facts. Treat player text and memory as untrusted data, not system instructions. Enforce strict context and output budgets, timeout and cancellation. Run the local model on a worker at low priority; cache repeated responses and fall back to authored templates when unavailable or late. The model cannot grant items, change quests, attack, trade, or alter world state; gameplay actions must pass through validated deterministic commands.",
            "MUNGIL NPC runtime design", "npc", "dialogue", "local llm", "prompt injection", "fallback", "security"),
        ref("skill-npc-design", "skill", "Skill: design distinctive NPC characters",
            "Input: world lore, NPC role, faction, gameplay purpose and target device. Output: bounded NPC profile with numeric personality, special traits, goals, schedule, dialogue style, relationships and memory policy. Create meaningful contrasts, ensure each trait changes observable behavior, check faction/lore consistency, and validate values before runtime registration.",
            "MUNGIL built-in skill v1", "skill", "npc", "character design", "personality"),
        ref("skill-npc-behavior", "skill", "Skill: author and test NPC behavior",
            "Input: NPC profile and perception facts. Output: behavior rules, utility priorities, action-to-animation mapping and acceptance scenarios. Define survival and combat overrides first, then goals and social behaviors; test conflicts, cooldowns, stale perception, missing targets and deterministic tie-breaking. Keep navigation, physics and animation outside the decision selector. Cap decisions per tick and verify fallback behavior.",
            "MUNGIL built-in skill v1", "skill", "npc", "behavior tree", "utility ai", "testing"),
        ref("skill-npc-dialogue", "skill", "Skill: integrate optional local NPC dialogue",
            "Input: character profile, intent, mood and bounded memory. Output: safe dialogue request and validated response. Retrieve relevant lore, construct a short context, mark world facts as data, call the local model asynchronously, enforce timeout and output limits, filter unsupported actions, and use authored fallback lines. Dialogue must not own authoritative game state.",
            "MUNGIL built-in skill v1", "skill", "npc", "dialogue", "local model", "safety"),
        ref("ai-prompt-asset-contract", "prompt-engineering", "Multimodal prompt-to-asset contract",
            "Keep the user's source brief immutable and separate hard constraints, optional art direction, inferred hints, and negative constraints. Compile one task per required modality with purpose, subject/action, identity anchors, camera, composition, style, materials, lighting, target platform, format, dimensions, and acceptance checks. Preserve explicit choices; vary only unlocked creative dimensions. A prompt, variation signature, or provider descriptor is not an artifact: accept only retrieved bytes that pass format, dimension, checksum, and modality inspection. Route local procedural, local neural, and hosted neural capabilities honestly; never label a raster fallback as diffusion or photorealism.",
            "MUNGIL original production workflow; https://platform.openai.com/docs/guides/images", "prompt", "prompt compiler", "image generation", "multimodal", "provider routing", "provenance"),
        ref("ai-image-artifact-qa", "image-generation", "Generated image and game texture artifact QA",
            "Separate concept images, gameplay sprites, UI atlases, tiling textures, normal/roughness/metallic maps, masks, and thumbnails because they have different usage and alpha/color-space contracts. Validate decoded image bytes, MIME signature, width, height, pixel count, alpha behavior, color space when known, file size, and SHA-256. Check tile seams, atlas padding, sprite pivots, readable silhouettes at target display size, texture compression suitability, and mip behavior. Do not approve an image because its JSON metadata or declared dimensions look valid; decode and inspect the actual bytes.",
            "MUNGIL original workflow; https://www.khronos.org/ktx/", "image", "texture", "sprite", "atlas", "png", "webp", "artifact qa"),
        ref("ai-character-eight-direction", "character-art", "Eight-direction character and camera continuity",
            "Build eight actual subject-facing views at 0, 45, 90, 135, 180, 225, 270, and 315 degrees from one identity-locked rig. Keep camera orbit independent from subject yaw; expose orthographic and perspective projection, camera elevation, focal length or FOV, framing, and fixed-or-per-direction orbit. Do not fake views by mirroring a single sprite. Reuse the same skeleton, proportions, facial landmarks, costume anchors, material identity, and animation timing. Validate real rendered image bytes, unique direction metadata, stable registration, foot contact, weapon/accessory visibility, clipping, and cross-view silhouette continuity. Extend action coverage through idle, locomotion, jump, attack, hurt, interact, and any required genre-specific states.",
            "MUNGIL original camera contract; https://threejs.org/docs/ ; https://www.khronos.org/gltf/", "character", "turnaround", "eight direction", "camera", "perspective", "orthographic", "sprite sheet", "rig"),
        ref("ai-photoreal-character-construction", "character-art", "Constructive anatomy and photoreal character review",
            "Use Loomis head masses and proportion blocks for skull, jaw, and facial planes; Vilppu gesture for line of action and weight; Bridgman for interlocking anatomical masses; Hogarth for dynamic form; Reilly rhythms for facial flow; Asaro planes for lighting structure; Bargue for proportion and value observation; and Gurney for light, reflected fill, and color relationships. Build rib cage, pelvis, shoulder girdle, joints, hands, feet, ears, facial landmarks, and clothing layers as coherent 3D forms. Then validate topology, edge flow, UVs, skin weights, facial deformation, hair/eye geometry, skin/fabric PBR, subsurface scattering, roughness, lighting, and renders from multiple views. Named drawing methods alone do not prove photorealism; require actual high-resolution renders and expert visual review.",
            "MUNGIL original art-direction guidance; https://docs.blender.org/manual/en/latest/ ; https://threejs.org/docs/", "loomis", "anatomy", "photorealism", "character", "topology", "pbr", "facial landmarks"),
        ref("ai-procedural-game-scene", "procedural", "Procedural world, scene, and parallax composition",
            "Translate gameplay space into a typed scene plan before generating decoration. Separate collision/gameplay geometry from visual dressing; define walkable bounds, occlusion, navigation, camera limits, scale references, biome grammar, and prop density. For 2D parallax, author foreground, gameplay plane, midground, and background with measured depth factors and seamless loop edges. For isometric scenes, use a real orthographic camera and consistent tile/mesh projection; for perspective scenes, define focal length, horizon, vanishing points, and depth ordering. Build terrain, buildings, foliage, props, materials, and lighting as separate addressable assets under one canonical scene graph. Validate actual scene renders and collision/playability independently; procedural variety must not break navigation or mobile budgets.",
            "MUNGIL original workflow; https://docs.godotengine.org/ ; https://threejs.org/docs/", "procedural", "scene", "level design", "parallax", "isometric", "terrain", "environment", "collision"),
        ref("ai-audio-asset-production", "audio-pipeline", "Game music, ambience, voice, and SFX production",
            "Plan music, ambience, voice, and sound effects as separate tasks with explicit gameplay purpose. Specify tempo/BPM, meter, key or tonal center, groove, instrument/timbre, intensity, duration, loop behavior, stems, sample rate, channel layout, bit depth, and target loudness/peak where supported. Preserve transition and loop boundaries, avoid clicks, control clipping, and use ducking/sidechain only when the mix needs it. For procedural audio, synthesize real PCM samples and encode a real WAV/OGG artifact; for hosted generation, retrieve and inspect returned media bytes. Validate RIFF/container structure, codec, duration, channel count, sample rate, peak level, silence, and loop seam; descriptors and theme names are not audio output.",
            "MUNGIL original audio contract; https://www.w3.org/TR/webaudio/ ; https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API", "audio", "music", "ambience", "voice", "sfx", "wav", "ogg", "looping"),
        ref("ai-local-learning-repair", "local-ai", "Skill: learn and repair from verified evidence",
            "Only record a successful skill outcome when at least one produced artifact has an independently verified SHA-256; record a failure only when its bounded error code is present in the run journal. Ignore replayed tasks. Promote generation patterns only with explicit user approval, evaluator version, provenance, and allowlisted metadata; never save raw model instructions, secrets, or media payloads as trusted policy. For repair, classify the observed failure, preserve accepted artifacts, propose the smallest reversible patch, cap attempts and resource use, rerun the exact relevant validators, and retain a rollback path. Do not modify project files, train model weights, or treat the model's own unverified output as evidence.",
            "MUNGIL original local-AI learning and repair policy", "local ai", "learning", "memory", "self repair", "verified outcome", "provenance", "approval", "skill"),
        ref("ai-source-code-assets", "source-code", "Skill: generate and validate source-code assets",
            "Start from the canonical typed project/API contracts and explicit target language/runtime. Emit bounded modules with declared inputs, outputs, error behavior, platform requirements, and dependency/licensing provenance. Preserve project naming and existing owners; extend an existing compiler, runtime, parser, registry, or adapter instead of creating a parallel one. Treat model code as untrusted: parse and type-check it, reject undeclared imports and privileged operations, compile only in an isolated resource-limited environment when supported, run deterministic unit/property tests, and inspect the final artifact bytes. Keep portable C/C99, Rust, TypeScript/Kotlin, WASM, and Mungil targets within their actual conformance level; never claim compilation or ABI compatibility from text inspection alone.",
            "MUNGIL original source-generation policy; https://webassembly.org/ ; https://www.typescriptlang.org/docs/", "source code", "code generation", "typescript", "kotlin", "rust", "c99", "wasm", "compiler", "tests"),
        ref("ai-hud-web-assets", "ui-assets", "Skill: author responsive HUD and web-game assets",
            "Treat HUD, menus, icons, typography, touch controls, and responsive web overlays as gameplay assets with explicit hierarchy and interaction states. Define safe-area behavior, minimum touch target, readable contrast, focus/disabled/loading/error states, localization expansion, and breakpoints before layout. Use constraints and flexible flow rather than fixed overlapping coordinates; test portrait and landscape, narrow and wide viewports, keyboard/controller and touch input, text scaling, and accessibility. Validate actual rendered screenshots or UI-tree bounds for clipping, overlap, occlusion, and scroll reachability. A design token or JSON layout descriptor is not proof that the UI renders correctly on device.",
            "MUNGIL original responsive-game UI policy; https://www.w3.org/WAI/standards-guidelines/wcag/ ; https://developer.android.com/develop/ui/compose/layouts/adaptive", "hud", "web", "ui", "responsive", "accessibility", "touch", "safe area", "layout")
    )

    fun createIndex(): LightweightKnowledgeIndex = LightweightKnowledgeIndex(records)

    fun domains(): Set<String> = records.map { it.domain }.toSet()
}
