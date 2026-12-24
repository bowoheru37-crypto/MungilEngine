# Offline GGUF model store and Android inference runtime

**Status:** Phase 1 model storage/import and resumable HTTPS download are merged by PRs #672 and #673. Phase 2 native-runtime implementation is on branch `feat/android-llama-cpp-jni-runtime-2026-12-25`; it is not merged or accepted until exact-head Android CI and API-21 validation pass. Issue #670 remains open.

## Canonical ownership

- `LocalModelStore`: private model files, manifest, GGUF header validation, streamed SHA-256, atomic publication, integrity checks and deletion.
- `AndroidLocalModelStore`: Storage Access Framework import, HTTPS download facade, conservative available-memory gate and the canonical in-process backend/coordinator factory.
- `LocalModelDownloader`: bounded HTTPS redirects, strong-ETag resume, private staging, cancellation and publication through `LocalModelStore`.
- `LocalLlmBackend` / `LocalLlmCoordinator`: one inference contract, explicit warm-up benchmark, no automatic cloud fallback, cancellation and unload lifecycle.
- `LlamaCppJniBackend`: the proposed in-process GGUF backend; no second provider registry or runtime is introduced.

## Phase 1 — implemented on main

- App-private `noBackupFilesDir/models` storage and versioned manifest.
- SAF/content-URI import, temporary `.part` staging, fsync, GGUF magic/version validation, SHA-256 and atomic same-directory publication.
- Optional publisher checksum verification; a locally computed checksum detects later corruption but does not authenticate an untrusted first download.
- Resumable HTTPS download with explicit Hugging Face host allowlist, manual redirect validation, Range + strong ETag resume, bounded content length, free-space reserve, progress/cancellation and completed-stage recovery.
- Partial files never enter the selectable model manifest.

## Phase 2 — current implementation candidate

- Pins `ggml-org/llama.cpp` to commit `8d72c26b8e9099e8e009ca94dad708e149171c0a`; the JNI library is built from source with CMake/NDK, not downloaded as an opaque binary.
- CPU-only baseline; no OpenMP, CUDA, Vulkan, OpenCL, GPU offload or architecture-wide `-march=native` assumption.
- Android ABI targets: `arm64-v8a` and `x86_64`; application `minSdk` remains 21.
- Native entry points use length-delimited UTF-8 byte arrays, opaque session IDs, bounded prompt/output/context/thread limits, model chat templates, seeded sampling and CPU abort callbacks.
- Only one in-process model session may be resident at a time. Model paths are obtained only after manifest path, file size, GGUF header and full SHA-256 verification.
- Model loading is gated by available RAM with reserved headroom for the KV cache and runtime. Model load, inference, cancellation and unload run away from the UI/game/render thread.
- JNI names are retained for minified release builds. An Android instrumentation smoke test verifies native library load/version/session cleanup without requiring model weights.
- The upstream MIT notice has one canonical source at `licenses/llama.cpp-MIT.txt` and is copied into the APK assets during Gradle `preBuild`; instrumentation verifies the packaged notice.

**Important:** this branch is a build/runtime candidate, not evidence of successful native compilation, model inference, API-21 physical-device compatibility, or production performance. The upstream Android sample's higher API floor does not prove API 21 support; this project must pass its own API-21 build/install test before merge.

## Remaining acceptance gates

1. Exact-head Android CI: debug/release native build, JVM tests, x86_64 instrumentation, API-21 install/launch and Web/CodeQL/security checks.
2. Test with real, licensed GGUF files from a verified publisher; the synthetic GGUF fixture is only a storage-format test.
3. Validate load/unload, repeated inference, cancellation during load and decode, malformed model, memory pressure, OOM recovery, process restart and storage corruption.
4. Airplane-mode test after model import/download: no hidden cloud fallback or network request during local inference.
5. Physical API-21 device benchmark: load latency, peak PSS/RSS, token/s, thermals, battery and frame pacing while the game renderer is active.
6. Model catalog/selection UI, warm-up benchmark presentation, user-visible memory failure reasons and full Studio Agent integration.
7. End-to-end prompt → validated GameSpec → existing asset/blueprint pipeline → preview/playtest, with repeat-prompt diversity and output-quality checks.

Do not mark issue #670 complete or production-ready until these gates pass. Model weights are not bundled in the APK or repository; each model's source, quantization and license must be shown and accepted before import.
