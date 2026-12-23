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
