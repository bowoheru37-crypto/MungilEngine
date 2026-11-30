# MUNGIL Local LLM — Runtime & Model Strategy (Run33 / WP1)

Status: implementation committed on `feature/local-llm-runtime-v1`; PR review and CI validation are pending. This is a bounded client/runtime contract, not a bundled model or native inference engine.

## Goals and device envelope

Primary target remains Android 13 / ARM64 / itel A70 class hardware (4 GB advertised RAM, low-end SoC). The application must remain usable with no model installed, no network, and no paid API. Keep game simulation and rendering independent from inference. Do not load a model on the UI thread or game loop.

Initial conservative policy:
- Model files live in app-private model storage, not APK assets, Git, or the app bundle.
- Start with a 0.1B–0.6B parameter class, quantized to 4-bit where supported; 1B+ is experimental and must pass device benchmarks first.
- Initial context target 1,024 tokens; output 192 tokens; hard context ceiling 4,096; output ceiling 512.
- One generation at a time; cancel on navigation/background; release the native session when memory pressure requires it.
- No automatic cloud fallback. Rules-only `LocalAiCore` remains available at all times.
- Never infer model readiness from configuration alone. Probe the server and pass a warm-up benchmark first.

These are starting limits, not measured performance claims. Record free RAM, peak PSS, model file size, cold-start latency, prompt latency, output latency, thermal state and battery drain on each device before raising limits.

## Runtime layers

1. **Tier 0 — deterministic engine core:** `LocalAiCore`, BM25 knowledge index, GameSpec parser and task planner. No inference dependency.
2. **Tier 1 — on-device model runtime:** `LocalLlmCoordinator` plus `LlamaCppLoopbackBackend`. The app talks only to a loopback llama.cpp OpenAI-compatible server. The server/model lifecycle is still external and must be packaged/managed in a later work package.
3. **Tier 2 — user-configured local LAN server:** existing `LmStudioProvider`; optional, explicitly configured, not required for offline operation.
4. **Tier 3 — cloud providers:** disabled by default and never selected without explicit user opt-in.

Model output is untrusted. It may suggest a GameSpec/blueprint but must pass strict JSON/schema validation. It cannot run shell/Kotlin/JS, invoke MCP tools, mutate project files, or export assets without a separate user-approved action.

## Runtime implementation in this work package

- `LocalLlmConfig` restricts the on-device server to HTTP loopback and validates the requested context/output policy. The actual llama.cpp context window must also be configured at server startup; the HTTP client cannot resize it.
- `LocalLlmCoordinator` requires a successful probe and warm-up benchmark before inference.
- Warm-up has an enforced 45-second coroutine deadline. Throughput is explicitly an estimate because the current OpenAI-compatible adapter does not expose reliable token usage.
- Generation is bounded to 8,192 prompt characters, 512 output tokens and 16,384 response characters.
- Coroutine cancellation propagates. Errors degrade the local runtime; no cloud fallback is attempted.
- The adapter reuses the existing `LmStudioProvider` transport, avoiding a second HTTP stack. llama.cpp documents `GET /v1/models` and `POST /v1/chat/completions`; the selected GGUF must have a compatible chat template.

## Model candidates — evaluate, do not auto-download

| Candidate | Why test it | Caveat |
|---|---|---|
| Qwen2.5-0.5B-Instruct, GGUF Q4 | Small instruction model; model card describes multilingual support and structured output improvements | Verify Indonesian quality, chat template, quantization provenance and exact license for the chosen GGUF file |
| SmolLM2-135M-Instruct, GGUF | Very small baseline for latency/memory measurements | Primarily English-oriented; not assumed suitable for Indonesian reasoning |
| SmolLM2-360M-Instruct, GGUF | Middle baseline for compact-device comparison | Benchmark Indonesian instruction following before adoption |
| SmolLM2-1.7B-Instruct, GGUF | Quality ceiling/reference on desktop or stronger devices | Not a default itel A70 candidate; memory/latency may be excessive |

No weights are checked into this repository. Fetch model files only from the original publisher or a trusted quantization publisher; preserve model card, exact revision, file SHA-256, quantization type, tokenizer/chat template, license and attribution in the model manifest. The license of a quantized derivative must be checked separately from the base model.

## Runtime technology decision

### Primary candidate: llama.cpp / GGUF
- Supports Android ARM64 and a loopback OpenAI-compatible server API.
- Quantized GGUF keeps model distribution separate from the APK.
- Android NDK builds must use a portable ARM64 baseline; do not globally force CPU ISA flags. Enable KleidiAI only after confirming the target's CPU compatibility and measuring it.
- The current Kotlin backend is an HTTP client contract only. It does not compile, package, start or manage llama.cpp yet.

### Secondary candidate: Google LiteRT-LM
- Native Android/Kotlin API and CPU/GPU execution are attractive for a later direct-in-process backend.
- Keep behind the same `LocalLlmBackend` interface; do not introduce it until model conversion, API compatibility, APK size and target-device performance are verified.
- Do not add both runtimes to the APK before a benchmark demonstrates a benefit.

### Retrieval and data
- Keep existing bounded BM25 retrieval as the default low-memory RAG path.
- Add a compact, curated MUNGIL knowledge pack: engine architecture, API/schema docs, templates, Qolbu rules, performance budgets, examples and troubleshooting.
- Each record must include stable ID, domain, title, source URL/revision, license, language, version, SHA-256 and content hash.
- Chunk by semantic heading, not arbitrary fixed-size slicing; deduplicate by content hash; cap each chunk to the current 4 KB index limit unless a separately tested storage index replaces it.
- Use embeddings/vector search only as an optional upgrade after measuring RAM, APK size and retrieval quality. Never require a remote embedding service for offline RAG.
- Keep benchmark/evaluation examples separate from training examples to prevent leakage.

## Data and asset governance

Do not commit model binaries, copyrighted books, scraped dumps, API keys, private user content or unverified assets. Store only small manifests, schemas, synthetic tests and links. Model files should be downloaded on demand with user consent, checksum verification, resumable transfer and explicit storage accounting. Keep source attribution and license metadata attached to every dataset/model/asset.

For MUNGIL-specific tuning, first build a small, reviewed Indonesian/English instruction corpus from original project documentation, authored examples and permissively licensed data. Split train/validation/test by source or project—not random adjacent chunks. Use LoRA/QLoRA on a workstation/cloud GPU only after a baseline proves that prompt templates + RAG are insufficient; do not train on the itel A70.

## Benchmark gate

Run at least 20 fixed tasks in Indonesian and English: game-spec extraction, JSON validity, prompt contradiction handling, engine API lookup, short code explanation, safety refusal, hallucination check and RAG citation accuracy. Report:
- cold-start and warm-start latency;
- prompt/output tokens per second (true provider metrics where available);
- peak app PSS and available-memory delta;
- model file and app package sizes;
- cancellation latency, crash/OOM rate and thermal/battery behavior;
- exact model revision, quantization, runtime build and device fingerprint.

Compare rules-only, BM25-only, model-only and model+RAG. Promote a model only if it improves task success without violating device stability and memory budgets.

## Implementation boundaries / next work

1. Add a model catalog and checksum-aware download manager with Android Storage Access Framework/app-private storage.
2. Build/package llama.cpp for ARM64 with a reproducible NDK workflow and a supervised lifecycle service; test process start/stop and loopback binding. Use a user-visible foreground/WorkManager workflow for long-running model download or inference only when the OS execution policy permits it.
3. Connect the coordinator to the Qolbu/Studio flow behind explicit user selection; keep Tier 0 as the immediate fallback.
4. Add cancellation, background policy, memory-pressure release and persistent benchmark history.
5. Add structured-output validation and RAG provenance citations before allowing model-assisted project changes.
6. Evaluate LiteRT-LM as a separate backend only after llama.cpp baseline results.

## References

- llama.cpp Android guide: https://github.com/ggml-org/llama.cpp/blob/master/docs/android.md
- llama.cpp Android/ARM64 build options: https://github.com/ggml-org/llama.cpp/blob/master/docs/build.md
- llama.cpp server API (models/chat completions): https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md
- Android WorkManager long-running workers: https://developer.android.com/develop/background-work/background-tasks/persistent/how-to/long-running
- Hugging Face pinned-revision and selective download workflow: https://huggingface.co/docs/huggingface_hub/main/en/guides/download
- Google LiteRT: https://developers.google.com/edge/litert
- LiteRT-LM: https://developers.google.com/edge/litert-lm
- LiteRT-LM Android skill/sample: https://github.com/google-ai-edge/litert-samples/tree/main/skills/android/litert-lm
- Qwen2.5-0.5B-Instruct model card: https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct
- SmolLM2 model family: https://huggingface.co/HuggingFaceTB/SmolLM2-135M-Instruct
- SmolLM2 135M GGUF candidate: https://huggingface.co/QuantFactory/SmolLM2-135M-Instruct-GGUF
- SmolLM2 1.7B GGUF candidate: https://huggingface.co/QuantFactory/SmolLM2-1.7B-GGUF
- Hugging Face dataset card example for Indonesian instruction data: https://huggingface.co/datasets/K-Ai-Official/Kai_V2
