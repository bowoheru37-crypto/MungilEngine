# External Procedural, Media and Generator Repository Audit

**Audit date:** 22 December 2026  
**Scope:** public GitHub repositories relevant to MungilEngine prompt compilation, procedural construction, image/video/audio generation, geometry, game-runtime interoperability and artifact validation.

This is a **curated engineering shortlist**, not an objective ranking or an assertion that every repository is production-ready for MungilEngine. Stars and recent commit dates are discovery signals only. A repository's source-code license does not automatically cover its model weights, training data, reference assets, hosted API, or generated outputs.

## Ten primary references

| Repository | Observed stars | GitHub source license | Relevant capability | MungilEngine adoption decision |
|---|---:|---|---|---|
| [Godot Engine](https://github.com/godotengine/godot) | 122,659 | MIT | 2D/3D game runtime, scene graph, import and gameplay integration patterns | Use as an interoperability and conformance reference. Do not create a second runtime or duplicate scene system. Build adapters only where the existing GameSpec/Scene/Runtime contracts need a tested bridge. |
| [Blender](https://github.com/blender/blender) | 24,116 | GNU GPL (see upstream `COPYING`) | Professional modeling, sculpting, rigging, UVs, animation, rendering and artist review | Use as an external DCC pipeline/artist-validation target. Keep GPL code isolated; do not copy or link GPL implementation into the MungilEngine core without an explicit licensing decision. |
| [MediaPipe](https://github.com/google-ai-edge/mediapipe) | 38,276 | Apache-2.0 | Face/pose landmarks and cross-platform perception pipelines | Use as an optional caller-side landmark provider. The existing adapter consumes geometric landmarks only; it must not become face identification, identity matching, authentication or biometric-template storage. |
| [Segment Anything 2](https://github.com/facebookresearch/sam2) | 20,406 | Apache-2.0 | Image/video segmentation and object masks | Consider an optional reference-image segmentation adapter for approved asset extraction and foreground/background separation. Validate masks and image provenance; model checkpoints and input data still require their own handling. |
| [Open3D](https://github.com/isl-org/Open3D) | 14,371 | MIT | Point clouds, registration, surface reconstruction and 3D geometry processing | Strong candidate for an optional offline/server-side geometry QA or reconstruction worker. Do not move its C++/Python stack into the Android/Web runtime. Define a small, versioned interchange format and resource caps first. |
| [ComfyUI](https://github.com/Comfy-Org/ComfyUI) | 152,437 | GPL-3.0 | Node-graph workflows for diffusion image and video pipelines | Integrate only as an external/local provider through a versioned workflow/API adapter. Do not embed or copy GPL code into the MungilEngine core. Workflow JSON is provider-specific and is not a replacement for the canonical production DAG. |
| [Wan2.1](https://github.com/Wan-Video/Wan2.1) | 17,777 | Apache-2.0 (repository/model statement) | Text/image-to-video, editing and video-conditioned generation | Evaluate as an optional video provider/worker. Keep model execution off low-memory Android devices; verify each model variant's memory, license, source-image rights, output codec and frame continuity before exposing a capability. |
| [AudioCraft](https://github.com/facebookresearch/audiocraft) | 24,078 | MIT (source code) | MusicGen, AudioGen, EnCodec and audio generation research | Use as an audio-provider architecture reference, not as an automatic commercial model dependency. The MusicGen model card explicitly licenses its weights under CC-BY-NC 4.0, distinct from the MIT code license; do not ship/use those weights for commercial MungilEngine output without separate rights. |
| [Promptfoo](https://github.com/promptfoo/promptfoo) | 28,717 | MIT | Prompt regression, provider comparisons, red-team and CI evaluation | Strong candidate for optional developer/CI tooling after dependency and fixture review. Keep golden prompts and test artifacts anonymized/consented; do not add it to the engine runtime or let evaluator scores substitute for visual/gameplay acceptance. |
| [Khronos glTF Validator](https://github.com/KhronosGroup/glTF-Validator) | 506 | Apache-2.0 | Structural validation of glTF/GLB artifacts | Use as an artifact-validation reference/tool. MungilEngine already has glTF validation coverage; do not add a duplicate validator. Verify actual GLB bytes, parse results, meshes, materials, skins, animations and bounds rather than trusting provider descriptors. |

*Star counts are a snapshot observed from GitHub repository metadata on 22 December 2026; they are not a quality ranking. License labels were checked against GitHub metadata and, where noted, repository license files/readmes.*

## Supplemental prompt and procedural references

- [DSPy](https://github.com/stanfordnlp/dspy) — MIT, observed 39,613 stars, updated 21 December 2026. Useful for metric-driven prompt/program optimization and structured LM evaluation. Adopt the evaluation methodology conceptually or through an optional CI harness; do not embed its Python runtime into the TypeScript, WASM or Android core.
- [OpenAI Procgen Benchmark](https://github.com/openai/procgen) — MIT. Useful as a reference for diverse seeded procedural environments and measuring generalization across generated levels. Adapt the benchmarking concept, not a separate game/runtime stack.
- [Hunyuan3D-2](https://github.com/Tencent-Hunyuan/Hunyuan3D-2) — 16,020 stars; the repository's license file is a Tencent Hunyuan 3D 2.0 Community License, **not a standard permissive MIT/Apache grant**. It contains territory-specific restrictions and additional commercial terms. Keep it as a research/hosted-provider candidate only after legal and model-use review; do not copy its implementation or assume its weights are freely usable in every territory.
- [MPFB2](https://github.com/makehumancommunity/mpfb2) — a Blender humanoid-generation add-on worth inspecting for feature concepts. The audit did not locate a root `LICENSE` or `COPYING` file through the repository contents endpoint; no code reuse is approved until the applicable license and third-party asset terms are independently established.

## Adoption rules for MungilEngine

1. **Preserve canonical owners.** Extend the existing Prompt Director, prompt profile contracts, GameSpec, production DAG/asset graph, provider router, humanoid mesh/rig, camera exporter, asset intake and QA validators. Do not add a second parser, registry, runtime, orchestrator or asset library.
2. **Prefer adapters over code transplantation.** Providers and DCC tools should sit behind existing typed provider/asset boundaries. External workflow JSON, model APIs and file formats must be versioned and validated at ingress.
3. **License source, weights and data separately.** Record the exact repository revision, source license, model-weight license, dataset/source-image conditions, provider terms and output rights for each capability. GPL and special community-license projects remain external until reviewed.
4. **Capability claims follow evidence.** A repository's existence, marketing claims, prompt text or a successful API response does not establish a working generator. Require downloaded bytes, SHA-256, MIME/signature, parser/decoder validation, resource budgets and target-engine import/preview tests.
5. **Keep heavy inference off the mobile core.** Blender, Open3D, ComfyUI, Wan2.1, AudioCraft and large neural models are external/server/desktop candidates. Low-end Android receives compact verified assets and bounded runtime data; it does not inherit Python/PyTorch/CUDA dependencies.
6. **Use privacy-preserving facial geometry.** MediaPipe/SAM2 references must only process user-approved inputs for the stated purpose. Facial landmarks are geometry input, never identity matching or a persistent biometric template. Source images and raw landmarks should be transient unless the user explicitly authorizes retention under a documented policy.
7. **Do not duplicate validation.** Keep the existing GLB/image/audio/video and prompt QA owners. Adopt external validators only as a source of conformance fixtures or optional CI tooling when the current validator demonstrably lacks a required check.

## Explicit non-adoption decisions

- No code from ComfyUI or Blender is copied into the core; use an external process/API boundary because of GPL obligations.
- No AudioCraft/MusicGen weights are bundled for commercial generation under the CC-BY-NC 4.0 model-weight license.
- No Hunyuan3D-2 model or derivative is used in production until territory and commercial terms are reviewed for the deployment jurisdiction and intended use.
- No MPFB2 implementation is reused until its license is located and its third-party assets are audited.
- No SAM2, MediaPipe, Open3D, Wan2.1 or other large model/runtime is added to the Android API 21 application package as a default dependency.
- No provider-specific graph is allowed to replace the canonical MungilEngine production DAG or claim end-to-end generation without artifact-backed tests.

## Verification checklist for any later adoption

- [ ] Record repository URL, exact commit/tag, license file URL and source checksum.
- [ ] Record separate model-weight, dataset, reference-asset and output terms.
- [ ] Confirm current maintenance state, security advisories, dependency footprint and platform compatibility.
- [ ] Document the exact capability gap in the existing MungilEngine owner before adding an adapter.
- [ ] Add bounded request/response schemas, timeouts, retries, cancellation and cost/quota limits.
- [ ] Add golden inputs and real artifact outputs with SHA-256 and structural checks.
- [ ] Test import/round-trip, camera/pose continuity, resource disposal and mobile budgets.
- [ ] Keep unsupported or unverified outputs explicitly marked partial/unsupported; do not silently claim production readiness.
