# MUNGIL Native Local LLM — Run34 WP2

Status: source implementation added on `feature/local-llm-native-wp2`; native compilation, APK assembly and physical-device inference remain pending CI/device verification. No model weights are committed or automatically downloaded.

## Architecture

```text
QolbuCore.createLocalAiBridge()
        |
        +--> LocalAiCore.parsePrompt()  [always first; offline deterministic]
        |
        +--> optional QolbuLocalAiBridge.assist()
                    |
                    +--> LocalLlmCoordinator (warm-up gate)
                              |
                              +--> LocalLlmRuntimeManager
                                        |
                                        +--> LocalModelManager
                                        |      HTTPS allowlist + byte cap
                                        |      exact size + SHA-256
                                        |      app-private filesDir
                                        |
                                        +--> NativeLlamaBridge (JNI)
                                                  |
                                                  +--> llama.cpp v1.1.0
                                                       arm64-v8a / CPU
```

The model is advisory only. Qolbu's deterministic GameSpec is authoritative and is returned even if native runtime is absent, model download fails, memory is low, benchmark fails, or inference errors. The model cannot execute code, call tools, or mutate project files.

## Native engine and reproducible build

- Dependency: `ggml-org/llama.cpp`, release `v1.1.0`.
- Pinned immutable commit: `171527522610996f5f0acf12334e185156ca8f44`.
- Native interface: llama.cpp C API behind a small JNI facade.
- ABI: `arm64-v8a` only; this intentionally excludes 32-bit ARM and x86 APK native variants.
- NDK: `27.2.12479018`; CMake: `3.22.1`.
- CPU-only baseline: `n_gpu_layers=0`, `GGML_NATIVE=OFF`, `GGML_OPENMP=OFF`, `GGML_LLAMAFILE=OFF`, `LLAMA_OPENSSL=OFF`.
- KleidiAI kernels are enabled only for the ARM64 build. Runtime dispatch must select compatible kernels; no global `-march` is forced.
- llama.cpp is fetched at CMake configure/build time; source is not copied into this repository. Native code is statically linked into `libmungil_llm.so`.

The build is deliberately CPU-only as a safe baseline for the itel A70 class. Vulkan/GPU/NPU paths are not enabled without verified device driver support and measured benefit.

## JNI implementation

`app/src/main/cpp/mungil_llm_jni.cpp`:
- loads GGUF only from a verified private file path;
- keeps one model loaded and creates a bounded inference context per request;
- serializes native access with a mutex;
- limits context to 256–4096 tokens, prompt to 8,192 UTF-8 bytes, output to 512 tokens, and CPU threads to 1–4;
- uses greedy decoding for predictable low-cost baseline;
- supports cooperative cancellation between generated tokens;
- frees context, sampler and batch after every generation; unloads model on release.

The native generation path is synchronous JNI, so Kotlin runs it on a dedicated single-thread executor. Cancellation sets an atomic native flag; it is cooperative and cannot interrupt a single long-running native decode operation mid-kernel.

## Model manager and supply-chain controls

`LocalModelManager`:
- downloads only HTTPS artifacts from the explicit host allowlist (default `huggingface.co` and `hf.co`, including subdomains);
- caps redirects at five and rejects HTTPS-to-HTTP downgrade or redirects outside the allowlist;
- requires a pinned exact byte count and 64-hex SHA-256 before publishing the model;
- streams to a temporary file, enforces a hard byte limit, fsyncs, hashes, then renames into app-private `filesDir/local-models`;
- checks free storage and retains no partial download after failure;
- never asks for broad storage permission and never writes model binaries into APK assets, Git or shared storage.

A model manifest must be pinned by the app/release owner. Do not accept a checksum supplied by the same untrusted download endpoint as proof of authenticity. Obtain checksum, revision, license and size from a trusted release/publisher record and review them before adding an artifact. The manager does not itself verify publisher signatures or model-card license claims.

### Manifest template

`docs/ai/model-artifact-template.json` deliberately contains no fabricated URL, checksum, revision or byte count. Populate only after selecting a specific immutable GGUF file and validating its license and SHA-256.

## Android lifecycle and memory

- Model load and file verification run off the UI thread.
- Native inference runs on a single dedicated executor and is serialized.
- `ProcessLifecycleOwner.onStop` unloads the model when the app moves to background.
- `ComponentCallbacks2` releases the model on memory pressure.
- Load is denied when Android reports low memory or less than 384 MiB available; devices reporting low-RAM status also reject model files larger than 512 MiB.
- Default native thread count is capped at two.
- The engine/game frame loop never invokes inference.
- A cancelled generation sets the native cancellation flag and does not publish partial output.

The process observer is lifecycle management, not a guarantee of background execution. No foreground service or WorkManager worker is added in this work package. User-visible long downloads and long background inference need a separate OS-compliant workflow; Android 14+ requires foreground service types and Android 15 imposes time limits on dataSync. Do not label inference as dataSync.

## Qolbu integration and fallback

Use:

```kotlin
val nativeRuntime = LocalLlmRuntimeManager(applicationContext)
val qolbuAi = QolbuCore.createLocalAiBridge(nativeRuntime)

// Always available, no model and no network required:
val deterministic = qolbuAi.parseOffline(prompt)

// Optional local model; deterministic GameSpec is still returned on failure:
val enriched = qolbuAi.assist(prompt, useLocalModel = true)
```

Before using the model, `LocalLlmCoordinator` probes the runtime and runs a warm-up. A successful warm-up is reused until process lifecycle or memory pressure unloads the model. If unavailable, Qolbu returns the same deterministic GameSpec with `source = "LocalAiCore"`.

Call `nativeRuntime.close()` when the owning application component is permanently disposed. After the process returns from background, call `loadModel(artifact)` again before requesting model assistance.

## Model candidate policy

Do not ship an unverified default model manifest. For the low-memory ARM64 target, evaluate one 0.1B–0.6B Q4 GGUF candidate first. Record exact file revision, bytes, SHA-256, chat template, tokenizer, license, and publisher. The earlier Run33 catalog is a shortlist, not a ready-to-download manifest.

Model candidates:
- Qwen2.5-0.5B-Instruct: https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct
- SmolLM2-135M-Instruct: https://huggingface.co/HuggingFaceTB/SmolLM2-135M-Instruct
- SmolLM2-360M-Instruct: https://huggingface.co/HuggingFaceTB/SmolLM2-360M-Instruct

The exact GGUF quantization derivative, chat template and license must be reviewed independently. Do not infer that a base model license automatically covers every third-party quantized file.

## Validation plan

CI must run:
1. JVM unit tests.
2. Android ARM64 CMake configure/build.
3. Debug APK assembly and APK ABI inspection.
4. Native smoke test on ARM64 emulator/device with a tiny licensed test GGUF.
5. Physical itel A70 profiling: cold model load, prompt latency, tokens/sec, peak PSS, free RAM, battery/thermal, cancellation latency and repeated load/unload stability.

No physical device benchmark is claimed in this PR. Promote a model only after 20+ bilingual evaluation cases from Run33 pass with grounded outputs and acceptable memory/latency.

## Upstream references

- llama.cpp Android guide: https://github.com/ggml-org/llama.cpp/blob/v1.1.0/docs/android.md
- llama.cpp C API header: https://github.com/ggml-org/llama.cpp/blob/v1.1.0/include/llama.h
- llama.cpp v1.1.0 release: https://github.com/ggml-org/llama.cpp/releases/tag/v1.1.0
- Android NDK stable native APIs: https://developer.android.com/ndk/guides/stable_apis
- Android Storage Access Framework: https://developer.android.com/guide/topics/providers/document-provider
- Android app storage/scoped storage: https://developer.android.com/training/data-storage
- Android security and file integrity checks: https://developer.android.com/privacy-and-security/security-best-practices
- Android process lifecycle: https://developer.android.com/guide/components/activities/activity-lifecycle
- Android memory callbacks: https://developer.android.com/reference/android/content/ComponentCallbacks2
- Android foreground service types: https://developer.android.com/develop/background-work/services/fgs/service-types
- Android 15 foreground service limits: https://developer.android.com/about/versions/15/behavior-changes-15
- Android WorkManager: https://developer.android.com/develop/background-work/background-tasks/persistent/getting-started
- LiteRT-LM Android Kotlin alternative: https://developers.google.com/edge/litert-lm/android
