# MUNGIL Engine — LM Studio Provider Integration (Run31 / WP1)

Status: merged to `main` in commit `e374e79e08f989640a758f53345a1658983216b7`. GitHub Actions run `46292217912` passed JVM tests, debug APK assembly, and artifact upload. Live server and physical-device verification remain pending.

## Decision

LM Studio is an optional inference provider, not a replacement for `LocalAiCore`. The deterministic offline parser, knowledge index, seven-stage planner, and current Qolbu/MCP behavior remain the fallback and must work with no model server configured.

The Android client talks to the OpenAI-compatible HTTP API. The official `@lmstudio/sdk` is a Node.js/TypeScript integration and belongs in a future optional server/desktop adapter, not in the Android APK or browser bundle.

## Implemented adapter surface

- `GET /v1/models`: discover loaded/available model identifiers.
- `POST /v1/chat/completions`: bounded non-streaming text completion.
- JSON Schema `response_format`: request structured output for validated blueprint enrichment.
- Optional Bearer token header; this class never persists the token.
- Connect/read timeouts, bounded request/response sizes, message/token caps, and HTTP error handling.
- HTTPS accepted by default. Plain HTTP requires an explicit opt-in and a loopback/private IPv4 host; public HTTP endpoints are rejected.
- Provider descriptor reports `AVAILABLE` until the caller has successfully probed it. Do not mark it READY merely because settings were saved.

## Runtime integration contract

1. Keep `LocalAiCore.parsePrompt()` and `LocalAiCore.plan()` as deterministic Tier 0.
2. Run remote/local-server inference only from a coroutine/worker, never from render, simulation, or frame callbacks.
3. Treat model output as untrusted input. Parse it, validate every field against the existing GameSpec/blueprint constraints, and reject unknown fields or oversized arrays/strings.
4. Let model output propose changes only. It must not execute Kotlin, shell commands, scripts, MCP tools, file writes, or exports directly.
5. Require an explicit user action before generation, provider dispatch, asset import, or export.
6. Do not silently fall back to a metered/cloud provider. Show the selected provider and ask for opt-in where applicable.
7. Keep tokens out of source control, logs, analytics, exported projects, and SharedPreferences plaintext.

## LM Studio setup

On the desktop/server that runs LM Studio:

1. Start the LM Studio server from Developer > Local Server or with `lms server start`.
2. Load a model and note its exact model id from `GET /v1/models`.
3. Enable API-token authentication for shared/network use.
4. Prefer HTTPS for device-to-server connections. If testing on a trusted private LAN with HTTP, explicitly enable the adapter's private-network opt-in and account for Android Network Security Policy; this does not automatically change the app manifest's cleartext policy.
5. Do not expose the unauthenticated server to the public internet.

Example configuration (do not commit real tokens):

```kotlin
val provider = LmStudioProvider(
    LmStudioConfig(
        baseUrl = "https://your-private-ai-gateway.example",
        model = "your-loaded-model-id",
        apiToken = tokenFromSecureUserInput
    )
)
val modelIds = provider.listModels()
val reply = provider.complete(
    listOf(LmStudioMessage("user", "Summarize this game concept"))
)
```

## Hardware and deployment boundary

- itel A70 is a client/editor/player target; do not assume it can host desktop-class inference.
- A desktop/server may host LM Studio; Android remains usable without it.
- Keep low-memory Canvas2D/eco runtime budgets independent from model context and inference memory.
- The adapter is HTTP client code only; no LM Studio model weights, daemon, or inference runtime are bundled in the APK.
- LM Studio local API is not automatically available on Android localhost. Use the host's reachable LAN address or a secured gateway; loopback refers to the Android device itself.

## Verification checklist

- [ ] Kotlin compile and unit tests on CI.
- [ ] Verify GET /v1/models against a real LM Studio server.
- [ ] Verify normal chat and JSON Schema output with a model that supports structured output.
- [ ] Verify timeout, server unavailable, invalid JSON, oversized response, and HTTP error cases.
- [ ] Verify offline Tier 0 path still works with no provider configured.
- [ ] Verify Android Network Security Policy for the chosen HTTPS/private-LAN deployment.
- [ ] Physical itel A70 test and memory/network profiling.

## Source references

- https://lmstudio.ai/docs/typescript
- https://lmstudio.ai/docs/developer/rest
- https://lmstudio.ai/docs/developer/openai-compat
- https://lmstudio.ai/docs/developer/openai-compat/structured-output
- https://lmstudio.ai/docs/typescript/agent/tools
- https://lmstudio.ai/docs/typescript/authentication
- https://github.com/lmstudio-ai/lmstudio-js
