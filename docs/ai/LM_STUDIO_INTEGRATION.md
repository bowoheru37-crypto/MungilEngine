# LM Studio integration status

## Current supported scope

MungilEngine currently has a **native Android Kotlin integration** for LM Studio through its OpenAI-compatible HTTP API. The Web Studio LM Studio SDK integration has been retired from the canonical Web dependency tree to remove the affected `@lmstudio/sdk` → Zod 3 dependency path.

- Android implementation: `app/src/main/java/ai/mungil/engine/LmStudioProvider.kt`.
- Android tests: `app/src/test/java/ai/mungil/engine/LmStudioProviderTest.kt`.
- Android UI/runtime owners include `MainViewModel.kt`, `LocalLlmRuntime.kt` and `HybridGamePlanner.kt`.
- Web Studio does **not** currently provide a supported LM Studio adapter. Do not describe the old browser WebSocket SDK flow as available.
- The Web `package.json` and `bun.lock` on main contain no `@lmstudio/sdk`, Zod, `zod-to-json-schema` or retired SDK package records. The `verify:no-zod` policy is part of the Web CI workflow.

This is deliberate SDK retirement, not proof of feature parity or a completed dependency-free Web REST replacement.

## Ollama server/VPS provider contract

The Web server-side prompt router already has an Ollama OpenAI-compatible text adapter. Its canonical environment contract is:

- `OLLAMA_BASE_URL`: exact origin only. Local development may use `http://127.0.0.1:11434`; hosted Vercel requires public HTTPS with a publicly resolvable host.
- `OLLAMA_API_KEY`: optional Bearer token for an authenticated reverse proxy; Ollama itself does not provide this authentication layer by default.
- `OLLAMA_TEXT_MODEL`: explicit model ID, for example `qwen2.5:7b`; model must be installed and allowed by the active free-only/model policy.

For a VPS, keep Ollama bound to a private interface and put it behind a TLS reverse proxy with authentication, request-size limits and network allowlisting. Do not expose port 11434 directly to the public internet. Vercel cannot reach a private RFC1918 VPS address unless a supported private connectivity path exists; use a reachable HTTPS origin instead. Never put the token in browser code or commit it to the repository.

The Web router currently supports structured text prompt generation over the OpenAI-compatible chat-completions route. This does not imply model pull/unload management, embeddings, native Ollama vision, streaming UI, image generation or GPU telemetry are integrated in the Web app. Those remain separate acceptance items.

## Android Ollama local runtime

The Android local runtime and existing Hybrid Planner UI can also connect to an Ollama server through its OpenAI-compatible endpoints. `OllamaLocalAiBackend` implements the existing `LocalLlmBackend` contract and reuses `LmStudioProvider` for bounded `GET /v1/models` and `POST /v1/chat/completions`; the existing Hybrid Planner uses the same provider adapter for schema-constrained review. Neither path creates a second provider router or HTTP client.

- Default on-device endpoint: `http://127.0.0.1:11434`.
- Loopback HTTP is permitted for local development.
- Private-LAN HTTP requires explicit `allowInsecurePrivateNetwork=true`; public HTTP is rejected.
- HTTPS endpoints are supported with normal TLS validation.
- Optional API tokens are sent only as Bearer authorization headers and are not persisted.
- Model discovery must succeed before the existing `LocalLlmCoordinator` warm-up benchmark can mark the backend READY.
- No automatic cloud fallback is performed when local inference is unavailable.
- Output tokens, response bytes and connection/read timeouts remain bounded by the existing mobile runtime contracts.

The new `OllamaLocalAiBackend` coordinator adapter is text-chat only. The existing Hybrid Planner can use the generic OpenAI-compatible structured-output adapter where the selected Ollama model/version accepts `response_format` JSON Schema. This does not claim native Ollama model pull/list lifecycle, streaming UI, tool execution, image payloads, embeddings or standalone tokenization through this Android integration. Model lifecycle management is a separate provider capability; see the LM Studio native REST section above.

## Android usage and security boundaries

The Android provider is a direct Kotlin HTTP integration and does not bundle model weights in the APK. It is separate from the Web TypeScript dependency graph. The provider should be treated as a user-configured local/network service; it is not a hosted inference backend.

- Use a trusted local LM Studio server and an explicit endpoint.
- Do not expose an unauthenticated LM Studio listener to an untrusted network.
- Use TLS and provider authentication for remote/shared endpoints where supported.
- Keep credentials out of logs, analytics, project files and source control.
- Bound request/response sizes and timeouts; propagate cancellation.
- Preserve Android's explicit network security policy: cleartext is disabled globally and only loopback development hosts are allowed by the current manifest network-security configuration.

The Android Kotlin implementation still requires its own capability and integration acceptance; removal of the Web SDK does not remove or validate Android behavior.

## Web replacement status

A dependency-free Web REST/SSE adapter has **not** yet been implemented or accepted. Do not claim that the old browser feature set has been preserved.

A future adapter must be a separate, narrowly scoped implementation with explicit capability flags and tests for:

| Capability | Acceptance requirement |
|---|---|
| Model discovery | Bounded `GET /v1/models`; handle unavailable endpoint and malformed responses |
| Chat completion | Bounded `POST /v1/chat/completions`; validate message and response shapes |
| Streaming | Parse SSE incrementally with frame-size limits and cancellation |
| Structured output | Only advertise where the tested server/model supports the requested response format |
| Model load/unload | Do not claim unless a documented, versioned endpoint is supported and tested |
| Tool calling | Advertise only after request/response compatibility and safe tool boundaries are tested |
| Embeddings | Separate bounded `POST /v1/embeddings` adapter and vector validation |
| Vision | Advertise only after image payload and selected-model compatibility tests |
| Tokenization | Do not claim a standalone tokenizer API unless a documented endpoint exists |

No Zod package or incompatible SDK override may be reintroduced. Use small dependency-free validators or an already-approved schema dependency only after security and bundle impact review.

## Dependency security disposition

GitHub advisory `GHSA-mrhx-c7xc-m3w5` affects the previously resolved Zod 3 dependency path. Forcing Zod 4 into the old SDK was tested and broke runtime compatibility; that override must not be restored.

The canonical Web manifest/lockfile and installed-dependency CI policy now prohibit Zod and the retired LM Studio SDK. This removes that Web dependency path when the policy passes on the exact commit. It does **not** prove Android dependency status, Web REST parity, or live LM Studio interoperability. Keep issue #183 open until the Android path and the explicitly scoped Web product decision are documented and all required tests are complete.

## Verification

For Web dependency policy, run:

```sh
bun install --frozen-lockfile
bun run verify:no-zod
```

CI additionally runs the policy on Node 22/24/26 and inspects installed package manifests. For Android, run the Gradle unit/build/instrumentation matrix and test against a real LM Studio server/model; source compilation alone does not prove endpoint compatibility.

## References

- [LM Studio developer documentation](https://lmstudio.ai/docs/developer)
- [LM Studio OpenAI compatibility](https://lmstudio.ai/docs/developer/openai-compat)
- [LM Studio server settings](https://lmstudio.ai/docs/developer/core/server/settings)
- [LM Studio server start / CORS](https://lmstudio.ai/docs/cli/serve/server-start)


## Live reconciliation — 17 December 2026

The current canonical Web tree no longer includes the retired `@lmstudio/sdk` / Zod dependency path, and Web CI enforces `verify:no-zod`. This is a security-motivated retirement of the Web SDK integration; it is **not** a dependency-free Web REST/SSE replacement and does not preserve the former browser SDK capabilities.

The Android Kotlin HTTP provider is a separate platform implementation. Its source presence does not prove live endpoint interoperability, model lifecycle parity, streaming/tool/vision parity or compatibility with every LM Studio version. Keep issue #183 open until:
- Android provider capability and live-server tests pass on its supported API/model matrix;
- the Web product decision is explicit (no adapter, or a separately scoped REST/OpenAI-compatible adapter with tested capability flags);
- exact dependency scans and Web/Android CI pass on the accepted mainline SHA.

Do not reintroduce the old SDK, Zod 3 path, or an unverified forced Zod 4 override. Do not describe SDK removal as a complete feature-preserving remediation.


## Android Ollama backend — 23 December 2026

A separate focused continuation adds `OllamaLocalAiBackend` to the existing `LocalLlmCoordinator` path. The backend reuses the canonical OpenAI-compatible Kotlin HTTP adapter, verifies model presence through `/v1/models`, then performs bounded chat completion through `/v1/chat/completions`. Loopback HTTP is supported by default; private-LAN HTTP is an explicit opt-in; public plaintext HTTP is rejected.

Loopback contract tests verify discovery, Bearer-token forwarding, model selection, chat output and the coordinator warm-up gate. They are mocked integration tests, not a live Ollama server/model acceptance run.


The Android Studio Agent settings card is now labeled for both LM Studio and Ollama. It accepts the Ollama local origin `http://127.0.0.1:11434` or an explicitly permitted private-LAN/TLS endpoint; the model discovery chips select the actual model ID returned by the server. Internal state identifiers and compatibility adapter names remain unchanged to preserve existing application contracts.


## Native model lifecycle implementation — 23 December 2026

A focused continuation adds Android support for the LM Studio 0.4+ native v1 model-management API: installed-model discovery, model load/unload, model download and download-job status. Requests use the existing bounded HTTP transport, authentication header, response byte ceiling, timeout configuration and cancellation checks. Identifiers, Hugging Face URLs, quantization values and resource settings are validated before requests.

Mocked loopback contract tests cover the documented endpoints and reject unsafe identifiers, non-HTTPS Hugging Face URLs, query-bearing model URLs, invalid job IDs and out-of-range context settings. These tests are not a substitute for a live LM Studio version/model smoke test. Exact-head Android CI must pass before merge.

Official API references:
- [List models](https://lmstudio.ai/docs/developer/rest/list)
- [Load model](https://lmstudio.ai/docs/developer/rest/load)
- [Unload model](https://lmstudio.ai/docs/developer/rest/unload)
- [Download model](https://lmstudio.ai/docs/developer/rest/download)
- [Download status](https://lmstudio.ai/docs/developer/rest/download-status)
