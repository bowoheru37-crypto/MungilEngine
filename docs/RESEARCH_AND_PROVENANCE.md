# Research, External References and Provenance

This document consolidates reusable findings from the engine comparison matrix, Godot source review, archive-import audits, old AIDE/AiStudio design notes and RUN-specific research folders. These materials are references, not proof that external engine code or assets were incorporated.

## 1. Architectural comparison set

| Project | Practices relevant to MungilEngine | Do not infer |
|---|---|---|
| Godot | Scene/server/driver boundaries, resource lifecycle, editor/runtime pipeline | Godot source is not merged into MungilEngine |
| Bevy | Explicit schedules, resources, system ordering and change detection | No wholesale ECS rewrite without benchmarks |
| Phaser | Browser scenes, Canvas/WebGL fallback and input | Phaser is not the 3D/native backend |
| raylib | Compact C interfaces and platform boundaries | A compact API still needs explicit ownership |
| libGDX | Shared domain logic and backend adapters | Not a drop-in for existing TS/Kotlin/C99 code |
| MonoGame | Content pipeline, graphics abstractions and packaging | Introduces a different .NET runtime |
| Cocos | TypeScript/JavaScript editor and asset workflow | Avoid a second editor/domain model |
| LÖVE | Small runtime and clear callbacks | Lua/2D scope does not replace the 3D stack |
| Stride | Entity/component, content compiler and animation | Full managed editor stack adds significant maintenance |
| Defold | Small production runtime, resource pipeline and packaging | Platform modules do not automatically transfer |

Adopt only ideas that reduce maintenance or improve measured correctness/performance: unique ownership, deterministic schedules, capability probing, bounded resources, reproducible content builds, generation-safe handles and context-loss recovery.

## 2. Godot 4.8 RC archive review

The two accessible generic Library archives are not identical and should not be conflated. `Compressedfile.zip` is a partial source tree (1,868 entries; no root version marker), while `Compressedfile(1).zip` identifies itself as Godot 4.8.0-rc (7,036 entries). Both archives passed CRC and path/symlink/encryption/duplicate checks. They are predominantly source code, not production animation assets.

- No wholesale Godot source was copied into the MungilEngine runtime as part of that audit.
- Reconstruct a complete, pinned upstream checkout before attempting an upstream build.
- Preserve upstream licenses and notices, including third-party and platform-specific sources.
- Map only required concepts to existing MungilEngine contracts; do not add parallel scene, resource, renderer or audio owners.
- Any selective source port requires dependency, build-flag, platform, license, API and test review.

## 3. Archive and source migration findings

Historical archive audits identified duplicated snapshots, unsafe legacy resource managers, old render-loop blocking/simulation-delta defects, duplicate model packages and TTS/audio lifecycle risks. The resulting policy is:

1. Inventory every archive/file with path, type, size, hash, license and provenance.
2. Classify candidates as integrated, superseded, reference-only, rejected or unreviewed.
3. Treat matching hashes as duplicate-content evidence, not proof that provenance and ownership are identical.
4. Port one tested vertical slice at a time through canonical interfaces.
5. Preserve original snapshots until reference, license and regression gates pass.
6. Retire old implementations only after references, builds, tests, migrations and rollback paths are clear.

Current comparison of the two accessible generic archives found 472 shared paths, all byte-identical by SHA-256; 1,396 paths unique to `Compressedfile.zip` and 6,564 paths unique to `Compressedfile(1).zip`. The larger archive contains four glTF test fixtures and three TSCN fixtures, but no identified production GLB/FBX/OBJ/Blend/USD/VRM animation library. Its `embedded_texture.gltf` fixture is a flat plane with 4 vertices, 2 triangles, a 2×2 embedded texture and zero animation clips. A self-contained GLB 2.0 copy and preview were generated and round-trip checked. The exact `Universal Animation Library[Standard].zip` archive was not accessible in the current conversation or Library search; no processing of that specific archive is claimed.

Earlier RUN40/RUN41 audits recorded 25 extracted ZIP archives, 2,151 regular files, 980 unique content hashes and 325 duplicate-content groups (1,171 repeated path copies). Those are historical inventory numbers, not a claim about current main tree contents.

## 4. Historical design material consolidated

- The old AIDE mobile project text is treated as legacy architecture reference. Android lifecycle, render thread, storage, network and script execution ideas have been superseded by current Kotlin/Compose and platform-adapter contracts; its old package/file layout is not current implementation.
- The AiStudio RUN5/RUN7 files and long-form T3D architecture/WASM prompt guides were consolidated into the current architecture, technical-contract, product and development documents. Static demo HTML, images and JSON assets remain separate from documentation.
- RUN47–RUN54 research logs contained repository acquisition scripts, safe ZIP extraction utilities, TSV repository manifests, comparison notes, portable-core designs, collision/save specs and broadphase references. Tooling and machine-readable manifests remain in tools/research; overlapping Markdown histories are consolidated here.
- The docs/ai evaluation JSONL files and model catalog are retained as machine-readable test/catalog data; they are not duplicate narrative documents.

## 5. Technical reference catalogue

### Security and uploads
- OWASP CORS Security Cheat Sheet: https://cheatsheetseries.owasp.org/cheatsheets/CORS_Security_Cheat_Sheet.html
- OWASP CSRF Prevention Cheat Sheet: https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html
- OWASP File Upload Cheat Sheet: https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html
- OWASP Path Traversal Prevention: https://cheatsheetseries.owasp.org/cheatsheets/Path_Traversal_Prevention_Cheat_Sheet.html
- OWASP Web Security Testing Guide: https://owasp.org/www-project-web-security-testing-guide/latest/4-Web_Application_Security_Testing/10-Business_Logic/09-Upload_of_Malicious_Files
- OWASP ASVS: https://asvs.owasp.org/
- NIST SSDF SP 800-218: https://csrc.nist.gov/pubs/sp/800/218/final

### Graphics and assets
- Godot 4.8 importing 3D scenes: https://docs.godotengine.org/en/4.8/tutorials/assets_pipeline/importing_3d_scenes/index.html
- Khronos glTF 2.0: https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html
- Khronos KTX: https://www.khronos.org/ktx/
- OpenGL ES 3.0 specification: https://registry.khronos.org/OpenGL/specs/es/3.0/es_spec_3.0.pdf
- WebGL 2: https://developer.mozilla.org/en-US/docs/Web/API/WebGL2RenderingContext
- Three.js resource disposal: https://threejs.org/manual/pages/how-to-dispose-of-objects.html
- meshoptimizer: https://github.com/zeux/meshoptimizer

### Android performance and audio
- Android game optimization: https://developer.android.com/games/optimize
- Android slow sessions: https://developer.android.com/topic/performance/issues/slow-session
- Android Adaptive Performance: https://developer.android.com/games/optimize/adpf
- AudioTrack: https://developer.android.com/reference/android/media/AudioTrack
- Android native audio: https://developer.android.com/ndk/guides/audio

### Protocol and interoperability
- Model Context Protocol 2026-07-28 overview: https://blog.modelcontextprotocol.io/posts/2026-07-28/
- MCP TypeScript SDK protocol versions: https://ts.sdk.modelcontextprotocol.io/v2/protocol-versions
- MCP 2026 migration guide: https://ts.sdk.modelcontextprotocol.io/v2/migration/support-2026-07-28

### Timing and runtime architecture
- Fix Your Timestep: https://gafferongames.com/post/fix_your_timestep/
- Game Programming Patterns: https://gameprogrammingpatterns.com/state.html
- WebAssembly: https://developer.mozilla.org/en-US/docs/WebAssembly
- Web Audio AudioWorklet: https://developer.mozilla.org/en-US/docs/Web/API/AudioWorklet
- LLVM LibFuzzer: https://llvm.org/docs/LibFuzzer.html
- SLSA: https://slsa.dev/spec/v1.2/

This catalogue is a set of source pointers. It does not imply a dependency, license grant or implementation adoption.


## 6. Procedural visual art and asset creation

The curated drawing, anatomy, character construction, hair, garment, digital painting, color management, perspective, architecture, CAD, pixel-art, MMD interoperability, PBR, sculpt baking, and asset-quality research is maintained in **[PROCEDURAL_VISUAL_ART_PIPELINE.md](PROCEDURAL_VISUAL_ART_PIPELINE.md)**. That document separates authoritative technical manuals from artistic study sources, records licensing/provenance constraints, maps research to existing canonical modules, and defines phased implementation and validation gates.

Newly curated primary references:
- Blender sculpting, multiresolution baking, retopology, UVs, texture painting and procedural hair: https://docs.blender.org/manual/en/latest/sculpt_paint/sculpting/index.html ; https://docs.blender.org/manual/en/latest/modeling/modifiers/generate/multiresolution.html ; https://docs.blender.org/manual/en/latest/modeling/meshes/uv/unwrapping/introduction.html ; https://docs.blender.org/manual/en/latest/sculpt_paint/texture_paint/introduction.html ; https://docs.blender.org/manual/en/5.0/modeling/geometry_nodes/hair/generation/generate_hair_curves.html
- Khronos glTF PBR and runtime interchange: https://www.khronos.org/gltf/pbr ; https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html
- Krita layers, perspective assistants, color management and mixing: https://docs.krita.org/en/reference_manual/layers_and_masks.html ; https://docs.krita.org/en/reference_manual/tools/assistant.html ; https://docs.krita.org/en/general_concepts/colors/color_managed_workflow.html ; https://docs.krita.org/en/general_concepts/colors/color_mixing.html
- Aseprite sprite / animation workflow: https://aseprite.org/docs/ ; https://aseprite.org/docs/animation/
- FreeCAD and Open CASCADE parametric CAD: https://www.freecad.org/ ; https://wiki.freecad.org/Online_Help_Toc ; https://dev.opencascade.org/doc/overview/html/
- MMD PMX/PMD/VMD/VPD interoperability: https://github.com/MMD-Blender/blender_mmd_tools

All reference links are study pointers only. Image/code reuse, redistribution, training use and inclusion in test fixtures require separate license and provenance approval.


## 7. Compiler, bytecode and portable-runtime references

These references inform the Mungil implementation without introducing a second compiler framework or a new mandatory runtime dependency.

- **WebAssembly Core Specification 3.0 (W3C Candidate Recommendation Draft, 8 December 2026):** https://www.w3.org/TR/wasm-core/ . Treat the core specification as the authority for binary validation and execution semantics. The 3.0 document is a Candidate Recommendation Draft, not a reason to enable draft features without a target compatibility matrix. Keep the production target on the explicitly tested feature subset.
- **WebAssembly specifications index:** https://webassembly.org/specs/ . Use it to distinguish core ISA rules from JavaScript/Web embedding APIs and WASI system interfaces.
- **WebAssembly Component Model and WIT:** https://github.com/WebAssembly/component-model ; https://github.com/WebAssembly/component-model/blob/main/design/mvp/WIT.md . WIT is a useful interface-definition reference for future cross-language host contracts. It is not a replacement for the existing versioned Mungil Host ABI v1 until a compatibility and size/performance study justifies migration.
- **WABT (WebAssembly Binary Toolkit):** https://github.com/WebAssembly/wabt . Use wat2wasm/wasm2wat and validation in CI and development tooling; keep WABT as a build/test tool, not a runtime dependency shipped to mobile users.
- **MLIR overview and documentation:** https://mlir.llvm.org/ ; https://mlir.llvm.org/docs/ ; https://mlir.llvm.org/docs/LangRef/ ; https://mlir.llvm.org/getting_started/DeveloperGuide/ . Adopt the engineering lessons—explicit operation/type contracts, verifier-valid IR before and after each pass, reusable transformation passes, progressive lowering, bounded traversals and staged domain abstractions. Do not add MLIR as a parallel Mungil IR or heavyweight runtime dependency. Extend the existing canonical Typed IR in compatible, versioned increments.
- **MLIR progressive lowering rationale:** https://mlir.llvm.org/docs/Rationale/RationaleLinalgDialect/ . Preserve high-level geometry/mesh/graphics information until domain-specific optimizations have run; lower only when target constraints require it.
- **Wasmtime fuel configuration:** https://docs.wasmtime.dev/api/wasmtime/struct.Config.html . Reference for deterministic instruction/fuel budgets and explicit trap/yield behavior. Mungil's own VM/WASM step-budget contract remains authoritative; tests must account for differences in exact fuel reporting on traps.
- **Android NDK common dependency/API-level pitfalls:** https://developer.android.com/ndk/guides/common-problems . Every native dependency must be checked against the application's minimum API and NDK/toolchain compatibility; the effective min API is constrained by native libraries as well as Gradle metadata.

### Applied engineering rules

1. Keep Mungil source and the canonical Typed IR as the only semantic authority; avoid importing MLIR/LLVM merely to gain an additional IR layer.
2. Keep IR passes verifier-guarded and independently testable. A pass must not crash on verifier-valid input; failed transformations must produce a stable diagnostic or leave the IR unchanged.
3. Preserve high-level domain operations (geometry, curves, surfaces, mesh topology, transforms and material intent) until domain optimizations are complete, then progressively lower to scalar/register operations supported by MBIN2 or WASM.
4. Treat MBIN2 v2 and Mungil Host ABI v1 as frozen compatibility contracts. Any wire/semantic change requires a new explicit version and cross-target golden fixtures.
5. Keep WASM feature selection explicit by browser/runtime/Android target. Preflight imports, memory, start sections and capabilities before instantiation; apply fuel/step and output-size limits.
6. Keep WABT and other compilers/validators in CI or developer tooling. Runtime shipping dependencies must be justified by measured APK, startup, memory and execution cost.
7. Keep the Android API 21 baseline as a release gate. Test native libraries and transitive dependencies, not only Kotlin source/API calls.

This reference section records engineering guidance only. It does not claim that MLIR, Wasmtime or the Component Model have been integrated as dependencies or runtimes.
