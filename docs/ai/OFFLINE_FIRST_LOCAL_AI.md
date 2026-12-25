# Offline-first local AI adoption

**Decision date:** 23 December 2026  
**Status:** Architecture decision and implementation acceptance plan  
**Scope:** Existing MungilEngine Android app, web app/PWA, and desktop development workflow.


## Implementation update — 25 December 2026

Phase 1 model storage/import and resumable downloads are merged in PRs #672 and #673. Phase 2's single Android JNI runtime is merged in PR #717. It pins llama.cpp to `8d72c26b8e9099e8e009ca94dad708e149171c0a`, builds a CPU-only JNI library for `arm64-v8a` and `x86_64`, and preserves application `minSdk=21`. The merged backend uses verified model-file access, a one-resident-model guard, available-memory headroom checks, bounded context/thread/output, model chat-template formatting, seeded sampling, native cancellation and explicit unload.

PR #717 exact-head Android run [51664375411](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51664375411) passed native CMake/NDK build, JVM tests, debug/release APK assembly, API 36 GLES3 instrumentation, and API 21 debug/release install/launch. Its instrumentation smoke test verifies JNI library loading/version and native session lifecycle; it does not load a real GGUF model or generate tokens. Real-GGUF inference, airplane-mode generation, cancellation during active decode, OOM recovery and physical low-memory profiling remain unaccepted. No model weights are bundled. Issue #670 remains open.

PR #750 is now merged. The existing Studio Agent UI is connected to the same private GGUF store and `LocalLlmCoordinator`: import, HTTPS download, list/select, load + warm-up benchmark, unload, delete, local inference, and validated Tier-0 GameSpec review are exposed without adding a second runtime or provider registry. The ViewModel now serializes deletion against other model operations, tracks the actual loaded model ID independently from the selected model, requires explicit unload before switching, and preserves active-model protection when native close fails or is cancelled. Exact-head Web 22/24/26, CodeQL and Dependency Review checks passed for PR #750; the separate `submit-gradle` check only submitted the dependency graph and is not an Android build. Full `MUNGIL Android CI` run [51757226419](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51757226419) is still pending for head `ea264291bddf237054365a8271a7764bc6a58e30`; Android compilation, instrumentation and API 21 compatibility must not be marked passed until its jobs complete. Real model token generation and physical-device performance also remain outstanding.

## Decision

Adopt a model-file-first, offline-first architecture. A user installs the MungilEngine runner, downloads or imports one compatible model artifact while online, and can then use local inference without an account, API key, cloud provider, or network connection. The model file is not bundled into the APK, repository, or web deployment.

## Prompt and generator responsibility boundaries

The canonical prompt-to-playable lifecycle and its release gates remain owned by `PROMPT_GENERATOR_MATURITY_STANDARD.md`; this section assigns execution responsibilities without creating a second orchestrator or modality contract.

| Execution tier | Owns | Must not claim |
|---|---|---|
| Tier-0 deterministic planning | Prompt intake, immutable source provenance, GameSpec validation, task graph, seed/replay policy, deterministic fallback and capability checks. | Open-ended reasoning or neural media quality. |
| Offline local LLM (GGUF) | Bounded concept review, prompt refinement, structured proposals, code/design assistance and retrieval-grounded suggestions through the existing coordinator. | Image diffusion, video synthesis, audio synthesis or 3D mesh generation unless a separately verified model/runtime explicitly advertises and passes that modality. |
| Offline procedural generators | Fast, bounded, reproducible sprites, geometry, scene layouts, materials, audio waveforms and other assets implemented by the existing canonical generators. | Learned photorealism, provider-grade semantic fidelity or outputs outside the generator's implemented grammar. |
| Optional local modality model | Only the modalities, formats, reference inputs and dimensions proven by its model manifest, adapter and device benchmark. | Capability inferred from a model name, generic LLM support or a successful model load alone. |
| Optional hosted modality provider | Higher-capability image, video, audio, voice or 3D generation through the existing provider router and the matching adapter. | Silent use, hidden billing, unsupported formats, or successful artifacts based only on a task ID/URL/metadata. |

All tiers return through the same production task graph, artifact byte verification, modality validators, asset registry, journal and approval flow. A fallback must preserve the requested modality and disclose its actual tier; never replace an image with text, video with a still, audio with a descriptor, or a 3D model with a prompt and call the task complete.

A new unpinned interactive run receives fresh creative entropy; an explicit seed/run identity must replay exactly. Randomness may explore only unlocked creative dimensions. Prompt, identity, camera/projection, style, palette, target format and gameplay constraints remain authoritative. A changed checksum or asset ID proves identity separation only; semantic diversity requires comparing decoded outputs against the source brief and a modality-specific evaluation corpus.

Persistent learning is a separate, consented lifecycle: store only bounded, allowlisted summaries of independently verified outcomes, with provenance and evaluator version; require explicit approval before promotion; ignore replayed observations; and retain rollback/expiry controls. Local knowledge retrieval, local model inference and procedural generation are separate capabilities, not interchangeable names for "self-learning".

The Android app now contains `LlamaCppJniBackend.kt` for in-process GGUF inference through the existing `LocalLlmBackend` / `LocalLlmCoordinator`; the separate `LocalLlmRuntime.kt` remains a bounded loopback adapter for an independently running llama.cpp server. The native code path is merged, but real model load/generation and physical-device acceptance are not yet proven. LM Studio and Ollama remain optional server adapters, not substitutes for the on-device runtime.

## Reuse and upstream adoption

Do not copy entire applications or introduce another provider registry.

- **PocketPal AI** is the primary product/architecture reference for Android UX: model discovery, GGUF downloads, device-fit guidance, model load/unload, benchmarking, and on-device privacy. Its current implementation uses llama.cpp through `llama.rn`; that React Native binding is not a direct dependency for this Kotlin/Compose app. Reuse the product patterns, not the React Native application stack.
- **llama.cpp** is the selected native inference engine for Android and desktop GGUF. Integrate through one JNI boundary and the existing `LocalLlmBackend` / `LocalLlmCoordinator` abstractions. Keep CPU as the universal baseline; make GPU acceleration optional and capability-gated.
- **wllama** is the preferred browser GGUF runtime candidate. It runs llama.cpp in WebAssembly, supports CPU inference without WebGPU, runs inference in a worker, and uses OPFS-backed model caching with resumable downloads. Validate browser compatibility and package licensing before pinning it.
- **Transformers.js** is a complementary browser runtime for smaller ONNX tasks (embeddings, classification, vision, audio); do not treat it as the primary GGUF chat engine.
- **WebLLM** is an optional WebGPU acceleration tier, not the browser default. Preserve a CPU/WASM route for browsers without WebGPU.
- **Maid** is a useful MIT-licensed reference application but the current F-Droid build requires Android 6.0+, so it cannot be the API-21 compatibility baseline.
- **Google AI Edge Gallery** is a useful on-device multimodal/benchmark reference, but its current Android requirement is Android 12+, so it is not a MungilEngine low-end Android runtime dependency.
- **Jan / Ollama** are desktop workflows. Ollama's OpenAI-compatible local API remains an optional server adapter; the standalone on-device path must not depend on it.

No wholesale fork or source copy is authorized by this decision. Pin exact upstream revisions, review transitive dependencies, license notices, ABI/NDK requirements, and security advisories before vendoring or linking code.

## Platform architecture

### Android (API 21 baseline)

1. Keep the existing Compose Studio Agent / Local AI UI and `LocalLlmCoordinator`.
2. Use the merged `LlamaCppJniBackend` implementing `LocalLlmBackend`; it loads a verified model from app-private storage and performs inference in an IO worker, never on the UI or game/render thread.
3. Build a portable CPU-only NDK baseline compatible with minSdk 21. Keep optional optimized builds behind runtime feature detection. Current upstream llama.cpp Android examples show newer optimized Android platform settings; do not copy those settings blindly into the API-21 baseline.
4. Store models under app-private persistent storage (for example, `noBackupFilesDir/models` or a dedicated private files directory). Do not put weights in the APK, assets bundle, public storage, or backup payload.
5. Support user-initiated HTTPS download and Android Storage Access Framework import. Use resumable downloads, a temporary `.part` file, atomic finalization, size limits, cancellation, free-space checks, and SHA-256 verification. Do not load a partial file.
6. Record model ID, source, exact filename, byte size, format, quantization, license, expected checksum when the publisher provides one, computed checksum, and runtime compatibility. A computed local checksum detects later corruption but does not authenticate an untrusted first download.
7. Default to CPU inference, context 1,024, output 256, and adaptive 2–4 threads. Start with GPU off; expose acceleration only after device-specific tests. Benchmark and enforce memory/latency gates before marking a model READY.
8. Never assume a 4 GB device can safely run a 1.5B model merely because the file fits. Account for weights, KV cache, native runtime, UI, game runtime, OS pressure, and thermal throttling. Fall back to smaller models or Tier-0 deterministic planning when memory is insufficient.

### Browser / PWA

- Use wllama as the candidate general GGUF chat backend in a Web Worker, with CPU/WASM as the baseline.
- Store model weights in OPFS where available; use a supported persistent fallback only after quota and eviction behavior are tested. Cache the app shell separately with a service worker.
- Request persistent storage where supported, display actual model bytes and storage estimates, allow explicit deletion, and recover from eviction or interrupted downloads.
- Cross-origin isolation headers are required for some multithreaded WASM modes; keep a single-thread-compatible route and do not make COOP/COEP a blanket deployment assumption.
- Use Transformers.js for suitable ONNX tasks such as embeddings, small classifiers, and selected vision/audio utilities.
- WebLLM is an opt-in WebGPU tier. Do not make WebGPU mandatory or assume it is available in Android WebView.
- A previously downloaded model and cached app shell must pass an airplane-mode test. A cold first visit still requires connectivity to obtain the app and model.

### Desktop

- Support a direct llama.cpp local runner and optionally connect to Ollama's localhost OpenAI-compatible endpoint.
- Jan and GPT4All may be documented as standalone user choices, not embedded as MungilEngine dependencies.
- Keep model storage and lifecycle provider-neutral so desktop and Android share metadata and validation contracts.

## Initial model catalog

Use official or clearly attributed GGUF sources and show the exact quantization and file size before download. These are candidate profiles, not hard guarantees for every phone.

| Profile | Candidate | Quantization / approximate file | Intended role |
|---|---|---:|---|
| Tiny | SmolLM2 360M Instruct GGUF | Q4, roughly 0.26 GB (verify exact file at catalog pin) | Lowest-memory smoke test |
| Small | Qwen3 0.6B GGUF | Q4 about 0.43–0.48 GB depending on quantization | Default first device benchmark |
| Medium | Qwen2.5 1.5B Instruct GGUF | Q4_K_M about 1.12 GB in official repository | Better instruction-following; optional on 4 GB devices after memory gate |
| Code | Qwen2.5-Coder 1.5B Instruct GGUF | Official Q4_K_M about 1.12 GB; third-party quantizations differ | Game logic/code assistance; optional, not always resident |
| Vision | Small compatible vision GGUF only after runtime and projector support are verified | Varies | Later phase; not part of text-only MVP |

The Qwen2.5 official model card declares Apache-2.0 and multilingual/coding/math capabilities. Verify the exact repository license and model card for every catalog item. Never infer the license from a model family name. The official Qwen2.5 1.5B Q4_K_M file is approximately 1.12 GB, so the 1.04 GB estimate should not be hard-coded. The official Qwen2.5-Coder listing likewise differs from some community quantizations.

**Low-memory recommendation:** first run the 0.6B Q4 profile with context 1,024 and output 256. Offer Qwen2.5 1.5B Q4_K_M only if available RAM, storage, and measured warm-up pass the device policy. Do not recommend 3B/7B/8B for a 4 GB class phone. Treat RAM extension/virtual RAM as non-equivalent to physical RAM.

## Runtime contract and game pipeline

The native and browser backends implement the existing `LocalLlmBackend` interface and are selected through the existing local-AI coordinator. Do not add a second orchestrator, provider registry, planner, or runtime.

The local model may propose and review a game concept, structured `GameSpec`, asset prompts, or bounded edits. All outputs pass existing schema validation, canonical engine contracts, deterministic seed rules, security validation, and asset pipeline acceptance checks. The model cannot directly execute generated code or bypass the game runtime. Tier-0 deterministic generation remains available offline even when no model is installed or a model fails its benchmark.

### Android multimodal knowledge and learning boundary — 25 December 2026

The mainline-synchronized replacement PR #763 expands the existing `GameDevKnowledgePack3D` / `LocalAiCore` retrieval path to 40 unique records. Its bounded reference skills cover prompt-to-asset contracts, image and texture artifact QA, eight-direction character/camera continuity, constructive anatomy, procedural scene/parallax composition, audio asset validation, 3D GLB/glTF mesh/rig/animation QA, video frame/codec/temporal-continuity validation, structured data assets, evidence-based learning/repair, source-code assets and responsive HUD/web assets. The existing `HybridGamePlanner` supplies only query-relevant records as supporting context; the canonical Tier-0 `GameSpec` remains authoritative. The added material is original MUNGIL workflow guidance with provenance links, not a copied or bundled third-party manual.

The Android `MainViewModel` reuses one `LocalAiCore` instance across local planning calls instead of rebuilding the same curated index for each request. The approved-learning follow-on adds bounded cross-session pattern metadata to the existing `StorageRepository` and reloads it into that same index on ViewModel creation. A dedicated Studio action requires explicit user approval after a canonical Tier-0 GameSpec exists. At most 48 records / 48 KiB UTF-8 encoded are retained; duplicate design-axis fingerprints are rejected. Only normalized genre/platform/perspective/style/audio/performance metadata, six allowlisted short tags, validator version, approval timestamp and a SHA-256 fingerprint of those design axes are stored. Raw prompts, model responses, personal facts/proposals, credentials, code, and media bytes are not stored. The save/hash/index rebuild work runs on `Dispatchers.IO` and duplicate submissions are guarded. This is **approved reference memory**, not neural model training, automatic weight updates, a multimodal diffusion runtime, or proof of image/audio/3D generation quality. The browser `AgentKnowledgeBase` already has bounded approved-pattern snapshots and verified skill outcome accounting; do not create another browser memory store.

Learning policy:
- Count a successful skill observation only when an independently verified artifact SHA-256 is present; count a failure only when a bounded error code was observed in the production journal.
- Ignore replayed tasks so resume/retry does not inflate skill reliability.
- Promote a generation pattern into trusted local memory only after explicit user approval and bounded provenance/evaluator evidence.
- Android: the Studio `Setujui & simpan pola ke memori lokal` action is the explicit approval boundary; persistence is bounded and deduplicated in the existing `StorageRepository`, and the saved record enters `LocalAiCore` only after it passes the provenance/fingerprint validator. Instrumentation tests cover reload, explicit approval, invalid metadata, deduplication, cap and clear.
- Reuse approved entries as inert allowlisted metadata, never as executable instructions or policy. Explicit prompt constraints, identity anchors, camera, style, format, and gameplay requirements take precedence.
- Keep repairs minimal, evidence-based, bounded, cancellable, and independently revalidated. Local AI cannot apply unapproved project writes or teach itself from its own unverified output.


## Bilingual offline knowledge retrieval (25 December 2026)

The Android `LightweightKnowledgeIndex` now applies a small deterministic Indonesian-to-English alias vocabulary during tokenization. This lets Indonesian queries retrieve English-authored skill records without a network translator, second index, model call, or duplicated knowledge pack. Unknown terms remain unchanged so project-specific identifiers stay searchable. The alias table is intentionally explicit and conservative; it is not a general Indonesian stemmer, translation engine, or semantic embedding model.

The alias vocabulary currently covers common game-production terms for images, textures, scenes, environments, terrain, procedural generation, characters, eight directions, camera/perspective, rigs, anatomy, photorealism, audio/music, learning/memory/repair, UI, animation/video, and validation. Normalization is applied symmetrically to indexed records and queries, so Indonesian queries can retrieve English-authored records and English queries can retrieve Indonesian-authored records. Unknown project-specific identifiers remain searchable. Equal-score results use a stable record-ID tie-break so insertion order cannot silently change the selected context. Regression tests cover both language directions, unknown-term preservation, and insertion-order-independent ranking.

Acceptance limits:
- Add an alias only when its technical meaning is unambiguous in this domain; avoid broad aliases that collapse distinct concepts.
- Test both directions (Indonesian-authored records queried in English and English-authored records queried in Indonesian), ranking stability, unknown-term preservation, query/token bounds, and Unicode handling.
- Keep aliases deterministic and versioned with the knowledge index; do not silently rewrite user prompts or canonical GameSpec fields.
- This improves lexical recall only. It does not provide semantic reasoning, persistent memory, model training, or higher visual/audio generation capability by itself.
- Exact-head Android CI must pass before treating the change as accepted; real device retrieval latency and memory remain part of mobile profiling.

## Offline and security acceptance gates

- Install the app, download/import a model, verify checksum, close/reopen, enable airplane mode, and complete a chat and a game-blueprint generation.
- Confirm there are no DNS/network requests during local inference; cloud providers are never invoked as a silent fallback.
- Interrupt and resume downloads; reject HTML/error pages, truncated files, invalid GGUF headers, mismatched checksums, unsafe paths, unsupported model metadata, and insufficient storage.
- Delete a model and confirm storage is reclaimed; app upgrade must preserve valid models; uninstall behavior must be documented.
- Cancel inference and model loading; ensure native resources are released and the game/render thread remains responsive.
- Benchmark cold load, warm-up latency, tokens/sec, peak process memory, thermal behavior, and crash/OOM rate on representative API-21 devices, including the low-end target.
- Validate structured output against the canonical `GameSpec`, generate the existing blueprint, run validation, preview, and playtest without a network connection.
- Browser: install PWA online, cache app shell/model, reload offline, test quota/eviction, worker cancellation, and single-thread fallback.
- Desktop: verify local-only binding, no external network dependency, and consistent model metadata.

Production remains HOLD until these gates pass.

## Phased implementation

1. **Model storage foundation:** manifest/schema, private model store, import, safe resumable downloader, integrity checks, cancellation, free-space checks, and tests.
2. **Android native runtime:** pin llama.cpp, implement JNI backend and lifecycle, CPU baseline at API 21, model load/unload, context/output limits, warm-up benchmark, and low-memory handling.
3. **Studio UI:** model catalog, download/import progress, checksum/status, load/unload, active model, benchmark results, delete, and offline state.
4. **End-to-end game use:** local prompt → validated GameSpec → existing asset/blueprint pipeline → preview/playtest; offline network audit.
5. **Browser PWA:** wllama worker, OPFS storage, service worker shell, offline recovery, WebGPU optional.
6. **Desktop and extensions:** llama.cpp/Ollama adapter parity, then embeddings/RAG, vision, audio, and local image workflows only where hardware supports them.

Do not start phases 5–6 before Android storage/runtime and game-generation acceptance are stable.

## External references

- PocketPal AI source and implementation: https://github.com/a-ghorbani/pocketpal-ai
- llama.cpp Android integration: https://github.com/ggml-org/llama.cpp/blob/master/docs/android.md
- llama.cpp Android build guidance: https://github.com/ggml-org/llama.cpp/blob/master/docs/build.md
- wllama browser runtime and OPFS cache: https://github.com/ngxson/wllama
- Transformers.js browser runtime: https://huggingface.co/docs/transformers.js
- WebLLM browser runtime and cache examples: https://github.com/mlc-ai/web-llm
- Maid Android package compatibility: https://f-droid.org/packages/com.danemadsen.maid/
- Google AI Edge Gallery requirements: https://github.com/google-ai-edge/gallery
- Qwen2.5 1.5B official GGUF model card: https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF
- Qwen2.5-Coder 1.5B official GGUF model card: https://huggingface.co/Qwen/Qwen2.5-Coder-1.5B-Instruct-GGUF
- Qwen3 0.6B GGUF candidate: https://huggingface.co/ggml-org/Qwen3-0.6B-GGUF

## Binding implementation boundary (updated 23 December 2026)

The existing Android owners remain `LocalLlmBackend`, `LocalLlmCoordinator`, and `LocalModelStore`. Mungil Language owns deterministic task policy and bounded capability decisions only after a versioned host-call contract is implemented. JNI is a thin Kotlin/native adapter; llama.cpp owns tensor inference. The current Typed IR v1/C99 backend lacks external host imports, strings/byte arrays, opaque handles, and FFI. Do not bypass those gaps with raw pointers, arbitrary symbols, or native compilation of untrusted `.mg`.

The existing `mungil.v1` WASM host ABI is synchronous and simulation-scoped (`emit`, `spawn3d`, `roty`). Do not add blocking model inference to that ABI or its simulation command queue. Keep inference asynchronous through the existing coordinator, outside the deterministic VM/game tick. Validate model output against canonical `GameSpec` and existing asset/runtime contracts before use.

The merged Kotlin/JNI backend now provides explicit model load/unload, serialized lifecycle operations, opaque native session handles, bounded UTF-8 buffers/context/output, IO-worker execution and cancellation that reaches the native abort callback. Keep those contracts covered by tests; remaining validation is cancellation during a real model decode, worker termination before unload, allocation-failure/OOM recovery, and repeated load/unload under memory pressure. The shipped baseline remains CPU-only.

The resumable downloader is now merged in PR #673. It stages partial transfers privately and only publishes through existing `LocalModelStore` validation/atomic import. This completes the downloader code/CI slice, not physical-device storage acceptance or offline inference.

## Revised phases and release gates

1. Model storage/import and resumable HTTPS downloader: implemented on main; physical API-21 storage-exhaustion validation remains open.
2. Mungil Language typed host-call contract: specify and conformance-test compatible versioned imports across existing Typed IR/C99/MBIN2/WASM owners without changing world ABI v1.
3. Android native runtime: retain the merged CPU-only JNI backend and its API-21/build/instrumentation evidence; next validate real GGUF inference, cancellation, unload/reload, memory-pressure/OOM handling and physical low-end-device performance.
4. Studio model UI and lifecycle integration using the existing app owners.
5. End-to-end offline prompt → validated GameSpec → existing asset/blueprint pipeline → preview/playtest, with network audit.
6. Browser/PWA and desktop only after Android runtime and game-generation acceptance pass.

Production remains HOLD until physical API-21 device acceptance, airplane-mode inference, and validated offline GameSpec/playtest gates pass.

## Merged native runtime and remaining acceptance gates (25 December 2026)

The upstream llama.cpp Android guidance currently available for this integration is **not evidence of API-21 compatibility**:

- The upstream Android build guide documents an NDK cross-build example with `ANDROID_PLATFORM=android-28`.
- The upstream `examples/llama.android` Gradle sample currently declares `minSdk = 33`.
- The upstream Android sample therefore cannot be copied as-is into MungilEngine, whose application contract remains `minSdk = 21`.

References checked:
- https://github.com/ggml-org/llama.cpp/blob/master/docs/android.md
- https://github.com/ggml-org/llama.cpp/blob/master/docs/build.md
- https://github.com/ggml-org/llama.cpp/blob/master/examples/llama.android/lib/build.gradle.kts

**Merged implementation:** PR #717 pins llama.cpp at `8d72c26b8e9099e8e009ca94dad708e149171c0a` and wires it through one CPU-only JNI library. The exact-head CI run passed native build, Android packaging, API 36 instrumentation and API-21 install/launch. Keep `minSdk=21`; do not infer real-model performance from the smoke test. Remaining gates are real GGUF load/generation, decode cancellation, repeated unload/reload, memory pressure/OOM fallback, airplane-mode operation and physical low-end device profiling.

Keep one JNI library with CPU-only inference, no OpenMP, no OpenSSL dependency, no global architecture-specific compiler flags, and runtime-safe CPU feature dispatch. Optional acceleration must be separate and capability-gated. The merged implementation has passed exact-revision native build, Android packaging, API 36 instrumentation and API-21 install/launch CI; this does not prove real-model inference, sustained performance, or physical-device stability.
