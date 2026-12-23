# LM Studio integration status

## Current supported scope

MungilEngine currently has a **native Android Kotlin integration** for LM Studio through its OpenAI-compatible HTTP API. The Web Studio LM Studio SDK integration has been retired from the canonical Web dependency tree to remove the affected `@lmstudio/sdk` → Zod 3 dependency path.

- Android implementation: `app/src/main/java/ai/mungil/engine/LmStudioProvider.kt`.
- Android tests: `app/src/test/java/ai/mungil/engine/LmStudioProviderTest.kt`.
- Android UI/runtime owners include `MainViewModel.kt`, `LocalLlmRuntime.kt` and `HybridGamePlanner.kt`.
- Web Studio does **not** currently provide a supported LM Studio adapter. Do not describe the old browser WebSocket SDK flow as available.
- The Web `package.json` and `bun.lock` on main contain no `@lmstudio/sdk`, Zod, `zod-to-json-schema` or retired SDK package records. The `verify:no-zod` policy is part of the Web CI workflow.

This is deliberate SDK retirement, not proof of feature parity or a completed dependency-free Web REST replacement.

## Android native REST model management

The Android adapter now includes a dependency-free implementation of the LM Studio native v1 model-management endpoints alongside the OpenAI-compatible inference endpoints:

| Operation | Endpoint | Implemented contract |
|---|---|---|
| Installed model catalog | `GET /api/v1/models` | Bounded model metadata, loaded instance IDs, vision/tool-use capability flags |
| Load model | `POST /api/v1/models/load` | Validated model ID and bounded context/eval-batch/GPU options |
| Unload model | `POST /api/v1/models/unload` | Exact instance-ID match required in the response |
| Download model | `POST /api/v1/models/download` | Catalog IDs or exact HTTPS Hugging Face model URLs; optional bounded quantization |
| Download status | `GET /api/v1/models/download/status/:job_id` | Bounded job ID and normalized progress/status fields |

Implementation and contract tests live in `LmStudioProvider.kt` and `LmStudioProviderTest.kt`. Download polling/backoff remains the caller's responsibility; the adapter does not create an unbounded polling loop. Tokenization remains unsupported. This does not yet implement SSE streaming, a full tool-execution loop, or Android image/vision request payloads; those capabilities must not be advertised as complete.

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


## Native model lifecycle implementation — 23 December 2026

A focused continuation adds Android support for the LM Studio 0.4+ native v1 model-management API: installed-model discovery, model load/unload, model download and download-job status. Requests use the existing bounded HTTP transport, authentication header, response byte ceiling, timeout configuration and cancellation checks. Identifiers, Hugging Face URLs, quantization values and resource settings are validated before requests.

Mocked loopback contract tests cover the documented endpoints and reject unsafe identifiers, non-HTTPS Hugging Face URLs, query-bearing model URLs, invalid job IDs and out-of-range context settings. These tests are not a substitute for a live LM Studio version/model smoke test. Exact-head Android CI must pass before merge.

Official API references:
- [List models](https://lmstudio.ai/docs/developer/rest/list)
- [Load model](https://lmstudio.ai/docs/developer/rest/load)
- [Unload model](https://lmstudio.ai/docs/developer/rest/unload)
- [Download model](https://lmstudio.ai/docs/developer/rest/download)
- [Download status](https://lmstudio.ai/docs/developer/rest/download-status)
