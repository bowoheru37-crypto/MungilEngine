# LM Studio integration status

## Current supported scope

MungilEngine currently has a **native Android Kotlin integration** for LM Studio through its OpenAI-compatible HTTP API. The Web Studio LM Studio SDK integration has been retired from the canonical Web dependency tree to remove the affected `@lmstudio/sdk` → Zod 3 dependency path.

- Android implementation: `app/src/main/java/ai/mungil/engine/LmStudioProvider.kt`.
- Android tests: `app/src/test/java/ai/mungil/engine/LmStudioProviderTest.kt`.
- Android UI/runtime owners include `MainViewModel.kt`, `LocalLlmRuntime.kt` and `HybridGamePlanner.kt`.
- Web Studio does **not** currently provide a supported LM Studio adapter. Do not describe the old browser WebSocket SDK flow as available.
- The Web `package.json` and `bun.lock` on main contain no `@lmstudio/sdk`, Zod, `zod-to-json-schema` or retired SDK package records. The `verify:no-zod` policy is part of the Web CI workflow.

This is deliberate SDK retirement, not proof of feature parity or a completed dependency-free Web REST replacement.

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
