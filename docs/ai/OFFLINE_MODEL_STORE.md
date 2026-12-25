# Offline GGUF model store and Android inference runtime

**Status (25 December 2026):** Model storage/import and resumable HTTPS download are merged by PRs #672 and #673. The CPU-only llama.cpp JNI backend is also merged by PR #717. Issue #670 remains OPEN because CI build/install evidence is not equivalent to real-model inference or physical-device acceptance.

## Canonical ownership

- `LocalModelStore`: private model files, versioned manifest, GGUF header validation, streamed SHA-256, atomic publication, integrity checks and deletion.
- `AndroidLocalModelStore`: Storage Access Framework import, HTTPS download facade, available-memory gate and factory for the canonical backend/coordinator.
- `LocalModelDownloader`: bounded HTTPS redirects, strong-ETag resume, private staging, cancellation and publication through `LocalModelStore`.
- `LocalLlmBackend` / `LocalLlmCoordinator`: the single inference contract and lifecycle owner, including warm-up benchmark, cancellation and unload. No automatic cloud fallback.
- `LlamaCppJniBackend`: the single in-process GGUF backend. Do not introduce a parallel model registry, inference runtime, or coordinator.

## Merged implementation

### Model storage and download — PRs #672 and #673

- App-private `noBackupFilesDir/models` storage and versioned manifest.
- SAF/content-URI import, temporary `.part` staging, fsync, GGUF magic/version validation, SHA-256 and atomic same-directory publication.
- Optional publisher checksum verification. A locally computed checksum detects later corruption but does not authenticate an untrusted first download.
- Resumable HTTPS download with explicit Hugging Face host allowlist, manual redirect validation, Range + strong ETag resume, bounded content length, free-space reserve, progress/cancellation and completed-stage recovery.
- Partial files never enter the selectable model manifest.

### CPU-only native inference — PR #717

- Pins `ggml-org/llama.cpp` to `8d72c26b8e9099e8e009ca94dad708e149171c0a`; JNI library is built from source with CMake/NDK.
- CPU-only baseline; no OpenMP, CUDA, Vulkan, OpenCL, GPU offload or architecture-wide `-march=native` assumption.
- Android ABI targets: `arm64-v8a` and `x86_64`; application `minSdk` remains 21.
- Native entry points use length-delimited UTF-8 byte arrays, opaque session IDs, bounded prompt/output/context/thread limits, model chat templates, seeded sampling and CPU abort callbacks.
- Only one in-process model session may be resident at a time. Model paths are obtained only after manifest path, file size, GGUF header and full SHA-256 verification.
- Model loading is gated by available RAM with reserved headroom for KV cache and runtime. Load, inference, cancellation and unload run away from the UI/game/render thread.
- JNI names are retained for minified release builds. Instrumentation smoke verifies native library load/version/session cleanup without requiring model weights.
- The upstream MIT notice has one canonical source at `licenses/llama.cpp-MIT.txt` and is copied into APK assets during Gradle `preBuild`; instrumentation verifies the packaged notice.

### CI evidence and its limits

PR #717 exact-head CI passed native build, Android packaging, API 36 instrumentation and API-21 install/launch. This establishes a build and platform smoke-test baseline; it does **not** establish successful real GGUF inference, sustained performance, thermal stability, or physical Itel A70 compatibility. Do not copy upstream Android sample settings blindly; the project maintains its own API-21 baseline.

## Remaining acceptance gates

1. Run a real, appropriately licensed GGUF model from a verified publisher; synthetic GGUF fixtures only test storage-format validation.
2. Validate real load/unload, repeated inference, cancellation during load and active decode, malformed model handling, memory pressure, OOM recovery, process restart and storage corruption.
3. Airplane-mode test after model import/download: verify inference makes no DNS/network requests and has no hidden cloud fallback.
4. Physical API-21 device benchmark: load latency, peak PSS/RSS, tokens/s, thermals, battery and frame pacing while the game renderer is active. Include the low-end target device.
5. Verify Studio model catalog/selection, warm-up benchmark presentation, user-visible memory failure reasons and full Studio Agent lifecycle integration against existing UI owners.
6. Complete local prompt → validated canonical GameSpec → existing asset/blueprint pipeline → preview/playtest, including repeat-prompt diversity and output-quality checks.
7. Recheck exact-head Android jobs on subsequent source changes; do not transfer a prior PR's API-21 result to a different untested SHA.

Do not mark issue #670 complete or production-ready until these gates pass. Model weights are not bundled in the APK or repository; each model's source, exact quantization, size and license must be shown and accepted before import.
