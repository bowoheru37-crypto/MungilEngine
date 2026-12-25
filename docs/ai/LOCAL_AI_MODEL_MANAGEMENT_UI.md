# Local AI model-management UI

The Studio Agent card uses the existing Kotlin provider and ViewModel. It does not create a second provider registry or inference runtime.

## LM Studio

1. Configure the LM Studio origin and optional ephemeral bearer token.
2. Run **Probe Models** to discover models exposed by the OpenAI-compatible API.
3. Run **Refresh Catalog** to read the native `/api/v1/models` catalog and loaded instances.
4. Select a catalog entry, then use **Load** or **Unload** for the returned instance.
5. Enter a model ID or an exact HTTPS Hugging Face model URL and an optional quantization, then use **Download Model**.
6. Use **Refresh Download Status** to query the bounded download job. The UI does not run an unbounded polling loop.

The native catalog and lifecycle controls are LM Studio-specific. Model metadata is bounded by the provider; credentials are held only in the current UI state and are not persisted.

## Ollama

Set the endpoint to `http://127.0.0.1:11434` (or an authenticated HTTPS reverse proxy for a remote VPS), then use **Probe Models** to discover installed model IDs and select one. The current Android Ollama backend reuses the existing OpenAI-compatible HTTP provider for chat and structured review. Native Ollama pull/list lifecycle controls are not represented as available in this UI yet.

## Generation and game use

The Hybrid Planner keeps the deterministic Tier-0 `GameSpec` and task graph authoritative. The optional local model returns only a bounded, schema-validated review; it cannot execute code or mutate the canonical spec. **Launch Playable Blueprint in Game** converts the validated Tier-0 spec fields into the existing `GeneratedGameBlueprintSpec` generator and enters through the existing `launchBlueprint` runtime path. This produces a game-ready blueprint using current engine generators; it is not a claim that arbitrary LLM-generated source code or assets have been executed.

## Acceptance still required

- Exact-head Android CI and Compose/UI tests.
- Live LM Studio catalog, download, load, unload, and inference tests against a supported server/model.
- Live Ollama discovery and generation tests.
- On-device playtest and memory/latency checks on Android API 21+ hardware.
- Production remains on HOLD until these checks pass.

## On-device GGUF management boundary — 25 December 2026

The current Studio panel described above manages **remote local-AI servers** (LM Studio and Ollama). It is not yet the on-device GGUF model manager.

The canonical on-device implementation already exists in these owners:

- `app/src/main/java/ai/mungil/engine/LocalModelStore.kt`: private GGUF files, manifest, format/header checks, SHA-256 verification, atomic publication and deletion.
- `app/src/main/java/ai/mungil/engine/LocalModelDownloader.kt`: bounded HTTPS download, resumable staging and cancellation.
- `app/src/main/java/ai/mungil/engine/AndroidLocalModelStore.kt`: SAF import, downloader facade, verified model listing and memory-budget check.
- `app/src/main/java/ai/mungil/engine/LlamaCppJniBackend.kt`: the single CPU-first in-process inference backend.
- `app/src/main/java/ai/mungil/engine/LocalLlmRuntime.kt`: the existing `LocalLlmBackend` / `LocalLlmCoordinator` lifecycle and benchmark contract.

**Verified integration gap:** the current `StudioAgentTab.kt` UI calls `MainViewModel` methods for LM Studio catalog/download/load/unload and Ollama discovery. A source search for `AndroidLocalModelStore` / `createInProcessCoordinator` finds the implementation and documentation, but no Compose/ViewModel consumer. Consequently, no user-facing action currently imports a GGUF file into the private store, lists verified on-device models, loads/unloads a JNI session, or exposes the native warm-up benchmark.

### Required next implementation slice

1. Extend the existing Studio/ViewModel owners with one on-device model state and a reference to the existing `AndroidLocalModelStore`; do not create another model registry or inference runtime.
2. Expose SAF GGUF import and the existing HTTPS downloader with explicit model ID, source/revision, license, quantization and optional publisher SHA-256. Show transfer progress and cancellation; never make partial files selectable.
3. List only manifest entries that pass integrity verification. Show actual model bytes and a conservative memory-fit result; do not claim a model is runnable merely because it was imported.
4. Load through `createInProcessCoordinator` and require the coordinator's real warm-up benchmark before displaying READY. Keep one resident session, unload before replacement/deletion, and release native resources on cancellation and lifecycle teardown.
5. Keep this path visibly separate from LM Studio/Ollama server connections. Local inference must not silently fall back to a cloud provider.
6. Add ViewModel/Compose tests for import errors, invalid GGUF, checksum failure, interrupted download, cancellation, memory rejection, load/unload, benchmark failure and UI state recovery. Retain API 21 as the app floor.
7. After UI integration, perform real-model inference and airplane-mode tests, followed by physical low-memory device profiling. CI compilation alone does not complete those acceptance gates.

Until this slice is implemented and verified, describe on-device GGUF storage/downloader/JNI as **implemented foundations**, and Studio GGUF management plus offline prompt-to-playtest as **not yet integrated / not accepted**.

