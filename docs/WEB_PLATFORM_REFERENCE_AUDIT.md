# Web Platform Reference Audit

**Scope:** research for the MungilEngine browser product: prompt-to-playable creation, live preview/playtest, asset workspace, discovery, project ownership and publication.

**Decision:** use external repositories as capability and implementation references. Do not bulk-copy repositories or replace MungilEngine's existing application shell, Prompt Director, production pipeline, AssetRegistry, project document, GameViewport, SandboxViewport, Firebase identity or authorization owners. Reuse individual source files only after checking the exact upstream commit, file-level notices, transitive dependencies, security posture, API compatibility and required attribution.

## Product-flow reference

- [InstaPlay](https://www.instaplay.ai/) — product benchmark, not an open-source code dependency. Its core journey is describe → generate → play → iterate → share, with Create and Explore surfaces. MungilEngine should reproduce the user outcome, not its branding, copy, visual assets or proprietary implementation.
- [InstaPlay Explore](https://www.instaplay.ai/explore) — discovery benchmark. MungilEngine Explore currently contains verified built-in demos only; community cards, creator metadata, ratings and play counts require real backend records.

## GitHub technical references

| Repository | Observed license / status | Relevant capability | MungilEngine adoption decision |
|---|---|---|---|
| [GameSmith](https://github.com/AbdulHannan031/gamesmith-ai-game-generator) | MIT; public; 8 stars at audit | Prompt-driven Canvas game agent, chat iteration, automated playtest/screenshots, arcade publication | Study agent iteration and playtest evidence. Do not import its Next.js/OpenAI app or introduce a second game runtime; route through the existing Prompt Director, compiler, runtime and production pipeline. |
| [OhMyGame Studio](https://github.com/htvu/ohmygame-game-studio) | Apache-2.0; public fork; 0 stars at audit | Agent-operated canvas, design docs, 2D/3D assets, live preview and publishing workflow | Study canvas/task orchestration and asset provenance. Its fork status and larger stack require upstream/source review before any file-level reuse. |
| [Game Forge](https://github.com/npmiaman/game-forge) | MIT; public; 3 stars at audit | Shared game kit, genre templates, headless bot playtesting and screenshots | Study genre acceptance fixtures and automated playtest strategy. Avoid copying templates that duplicate existing MungilEngine gameplay owners. |
| [GDevelop](https://github.com/4ian/GDevelop) | MIT for Core, GDJS, newIDE and Extensions; 30k+ stars at audit | No-code creator IDE, event-based behaviors, examples, publishing ecosystem, PixiJS/Three.js runtime stack | Strong product/editor benchmark for accessible authoring and asset ecosystem. Folder-level license files must be checked; GDevelop name/logo remain proprietary. Do not import its IDE/runtime wholesale. |
| [PixiJS](https://github.com/pixijs/pixijs) | MIT; public; 49k+ stars at audit | Mature WebGPU/WebGL HTML5 rendering engine | Reference rendering, texture, batching and lifecycle techniques only; do not introduce as a second renderer without profiling and architecture approval. |
| [Godot Engine](https://github.com/godotengine/godot) | MIT; public; 122k+ stars at audit | Mature 2D/3D engine, editor, import/export and project workflow | Benchmark project UX, editor ergonomics and import/export concepts. Do not replace MungilEngine runtime or duplicate the editor architecture. |
| [Phaser](https://github.com/phaserjs/phaser) | MIT; public; 41k+ stars at audit | Mature browser 2D framework and examples | Reference browser input, lifecycle, rendering and performance techniques only. Do not add Phaser as a parallel runtime while the existing 2D runtime owns Play. |
| [PlayCanvas Engine](https://github.com/playcanvas/engine) | MIT; public; 17k+ stars at audit | WebGPU/WebGL2 3D engine and asset/runtime techniques | Reference GLB, rendering, lifecycle and WebGPU/WebGL compatibility techniques. Do not replace the existing 3D runtime or add an overlapping engine without an approved architecture decision. |
| [glTF-Transform](https://github.com/donmccurdy/glTF-Transform) | MIT; public; ~2.2k stars at audit | glTF 2.0 read/write, inspect, optimize and transform assets | Strong candidate for an isolated build-time optimization adapter (mesh/texture transforms and validation fixtures). Do not ship its full dependency graph in the low-end browser runtime without bundle and memory profiling. |
| [Khronos glTF-Validator](https://github.com/KhronosGroup/glTF-Validator) | Apache-2.0; public; 500+ stars at audit | Official glTF structural/specification validation | Use as an authoritative CI/server ingestion gate alongside existing bounded preflightGltf; preserve error budgets and never instantiate untrusted files before preflight. |
| [glTF Sample Assets](https://github.com/KhronosGroup/glTF-Sample-Assets) | Public; repository-level license not asserted; per-asset licensing must be checked | Khronos sample models covering glTF features and edge cases | Use as validation/test fixtures only after reviewing each asset's own license and attribution. Never treat the entire sample repository as uniformly licensed. |
| [KTX-Software](https://github.com/KhronosGroup/KTX-Software) | NOASSERTION in repository metadata | KTX/KTX2 texture container tools | Useful format reference; no source copying until the exact file and license/NOTICE are verified. |
| [Basis Universal](https://github.com/BinomialLLC/basis_universal) | Apache-2.0; public; ~3.2k stars at audit | GPU texture supercompression and transcoding | Candidate for optional offline/build-time KTX2/Basis conversion. Keep transcoding off the initial mobile critical path; verify patent, NOTICE and WASM size implications. |
| [Google model-viewer](https://github.com/google/model-viewer) | Apache-2.0; public; ~8.4k stars at audit | Web component for interactive glTF/GLB viewing and AR | Benchmark accessible model-preview controls and loading states; do not add a second viewer stack where the existing Three.js preview suffices. |
| [Three.js](https://github.com/mrdoob/three.js) | MIT; public; ~122k stars at audit | Existing browser 3D runtime and GLTFLoader ecosystem | Already the canonical browser preview dependency. Extend existing loaders/preview owners rather than introducing Babylon/PlayCanvas as competing renderers. |
| [Babylon.js](https://github.com/BabylonJS/Babylon.js) | Apache-2.0; public; ~26.7k stars at audit | Full browser 3D engine, asset importers and tooling | Reference importer/rendering lifecycle techniques only. Do not introduce as a second runtime. |

Star counts are a point-in-time repository metadata observation, not a quality or maturity certification. The AI game-studio examples are smaller projects; their workflows are useful references but must not be described as production-proven simply because they are public.

## Asset pipeline integration decisions

- Keep AssetRegistry, liveAssetBridge, projectArchiveExport, projectImporters and the existing Three.js GLTFLoader as the single runtime/persistence path.
- Use existing bounded preflightGltf for fast client-side rejection. The official Khronos validator is a separate conformance gate for CI/server ingestion; do not move its Node-only package into the browser bundle.
- Evaluate glTF-Transform as a controlled offline/worker optimization stage for quantization, mesh compression, texture resize/transcode and metadata cleanup. Record source hash, transformed hash, options, tool version and validation report so transformations are reproducible and reversible.
- Evaluate Basis/KTX2 only behind an explicit asset-pipeline capability and hardware tier. Require texture quality comparison, decode compatibility, memory caps and API 21 fallback before enabling it by default.
- Treat sample asset repositories as test fixtures with per-file license review, not a pool of unlicensed production content.

## Integration map

1. **Create / prompt:** extend src/components/UnifiedMediaStudio.tsx, src/engine/promptDirector.ts, src/engine/gameProductionCompiler.ts and the existing production pipeline. Preserve the user brief and explicit constraints; make generation inspectable, cancellable and reversible.
2. **Play / verification:** use GameViewport, SandboxViewport, the existing browser runtime and existing test/diagnostic owners. Add repeatable playtest scenarios and screenshot evidence without introducing a second runtime.
3. **Assets:** keep AssetRegistry, intake/staging, project archive import/export and GLB preview as canonical owners. Require byte validation, provenance, budgets and lifecycle disposal.
4. **Explore / catalog:** current Explore cards are built-in experiences only. A public catalog requires authenticated creator identity, explicit public/private visibility, owner-scoped reads/writes, moderation, abuse controls and verified publication records.
5. **My Games:** current project index and documents are browser-local (localStorage). Do not label this as cloud-synced. The existing Base44 GameProject gateway uses a server-side shared personal-access token and does not establish Firebase user identity or per-project owner authorization in its handler; it is therefore not an approved private-project persistence path as-is. Cloud ownership must be implemented through an approved existing persistence owner, strict Firestore/storage rules or a verified server authorization boundary, conflict handling, migration and cross-account negative tests.
6. **Publish / share:** reuse the existing compiler/archive/build owners. Publish only validated artifacts with immutable provenance, access policy, rollback and abuse reporting.

## Reuse and licensing gate

Before copying any external source file:
- Pin the exact repository commit and file path; review the file header and repository license, including third-party notices.
- Confirm the license permits the intended use and preserve required copyright, license and NOTICE text. Apache-2.0 files may carry patent and NOTICE obligations; MIT files still require preserving copyright and license notices.
- Review dependency licenses and vulnerabilities; do not import a full framework for a small reusable helper.
- Compare behavior with the current canonical owner and adapt through a narrow patch rather than adding a parallel subsystem.
- Add tests for MungilEngine contracts, API 21/mobile budgets, security boundaries, accessibility and resource cleanup.
- Record source provenance in the change/PR. If provenance or compatibility is unclear, reimplement the needed behavior independently rather than copying.

**Current outcome:** this audit has informed architecture and UX decisions. No third-party application or runtime has been bulk-copied into MungilEngine. The first implementation work remains inside existing MungilEngine owners.
