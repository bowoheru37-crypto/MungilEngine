# LM Studio integration

## Overview

MungilEngine has two deliberately separate LM Studio paths:

- Android retains the existing Kotlin OpenAI-compatible HTTP adapter and local runtime. This continues to work without the TypeScript SDK and does not bundle model weights in the APK.
- Web Studio uses the official `@lmstudio/sdk` directly from the user's browser to the user's LM Studio server over WebSocket. Local requests and the optional API token never pass through MungilEngine's Vercel/API backend.

This avoids an invalid serverless assumption: a Vercel function cannot use `localhost` to reach the user's computer.

## Browser setup

1. Install and open LM Studio on the same computer that runs the browser.
2. Download an instruction/chat model. A model with reliable JSON-schema support is recommended for Prompt Director; a tool-use trained model is recommended for agent features.
3. Start the LM Studio server, normally on port 1234.
4. Enable **CORS** in LM Studio Server Settings / Developer page, or start the server with `lms server start --cors`.
5. In Generator Studio, select **LM Studio · local WebSocket SDK**, set `ws://127.0.0.1:1234`, and choose Connect & list models.
6. Select a downloaded language model and generate the prompt package. The result must still pass MungilEngine's complete local PromptDirector validator.

For a shared or trusted-network server, enable LM Studio API authentication and paste a scoped API token into the session-only field. Do not expose an unauthenticated LM Studio server on a network you do not trust. The UI allows plain `ws://` only for loopback by default. Private-LAN or `.local` endpoints require explicit user opt-in; public endpoints must use `wss://`.

The endpoint can fail in browsers that deny local-network or loopback access. Grant the browser's local-network permission when prompted. For remote devices, use an authenticated TLS WebSocket endpoint (`wss://`) and an explicit origin policy at the network gateway.

## Implemented SDK capabilities

The browser adapter in `src/engine/lmStudioSdk.ts` provides bounded wrappers for:

- Connect / authenticate, list downloaded models, and list loaded LLM and embedding models.
- Chat completions and text completions with streaming, output caps and cancellation.
- Strict JSON Schema Prompt Director generation with streaming preview and downstream validation.
- Token count and tokenization.
- Text embeddings with vector validation.
- Unload loaded LLM models.
- Image input for vision-capable models.
- Read-only agent tool calling through the SDK's JSON-Schema raw tool interface. The tools expose deterministic prompt analysis and published MungilEngine target constraints only; they cannot run shell commands, write files, export assets or mutate projects.

Model loading is on demand via the SDK model handle. Model capabilities depend on the selected downloaded model; a listed model is not proof that every modality or tool is supported.

## Security and resource boundaries

- The SDK is dynamically imported only when needed.
- The LM Studio token and endpoint remain in React memory; they are not written to localStorage, project records, API requests, telemetry or logs.
- No browser-to-Vercel proxy is used for local inference.
- Endpoints reject credentials, paths, query strings and fragments.
- Public remote connections require WSS. Plain WS is limited to loopback or an explicit private-network opt-in.
- Generation caps Prompt Director output at 256 KiB and validates the parsed package locally before exposing it to the project.
- User cancellation is forwarded to the SDK through AbortController.
- Android's Kotlin provider, loopback runtime, offline Tier-0 planning and their tests are retained unchanged.

LM Studio browser connectivity requires the LM Studio server's CORS/origin settings and browser local-network permission to permit the calling origin. Enabling browser access expands the local server's attack surface; use API-token authentication on shared devices and do not bind an unauthenticated server to `0.0.0.0`.

## Verification

Run `npm test`, `npm run lint`, and `npm run build`. The unit tests cover endpoint policy and malformed endpoint rejection. CI can validate compilation and tests, but live model access still requires a running LM Studio server and an installed model on the user's device.

## Official references

- [TypeScript SDK](https://lmstudio.ai/docs/typescript)
- [Authentication](https://lmstudio.ai/docs/typescript/authentication)
- [Chat completions](https://lmstudio.ai/docs/typescript/llm-prediction/chat-completion)
- [Structured response](https://lmstudio.ai/docs/typescript/llm-prediction/structured-response)
- [Cancellation](https://lmstudio.ai/docs/typescript/llm-prediction/cancelling-predictions)
- [List local models](https://lmstudio.ai/docs/typescript/manage-models/list-downloaded)
- [List loaded models](https://lmstudio.ai/docs/typescript/manage-models/list-loaded)
- [Embedding](https://lmstudio.ai/docs/typescript/embedding)
- [Tokenization](https://lmstudio.ai/docs/typescript/tokenization)
- [Image input](https://lmstudio.ai/docs/typescript/llm-prediction/image-input)
- [Agent tool calling](https://lmstudio.ai/docs/typescript/agent/act)
- [LM Studio server settings](https://lmstudio.ai/docs/developer/core/server/settings)
- [LM Studio server start / CORS](https://lmstudio.ai/docs/cli/serve/server-start)

## Dependency security status

The official `@lmstudio/sdk@2.1.0` depends on Zod 3. GitHub advisory GHSA-mrhx-c7xc-m3w5 marks versions below 4.6.6 as affected; no patched Zod 3 release is available. A forced Zod 4 override is incompatible with SDK 2.1.0 (runtime failure in `llmLoadModelConfigSchema.innerType`) and is intentionally not used.

The SDK dependency already exists in MungilEngine's backend LM Studio adapter on `main`; this browser integration does not add a new package dependency. The advisory is an unresolved upstream risk, not a resolved vulnerability. Keep LM Studio restricted to user-controlled local/private services, require authentication on shared servers, preserve strict endpoint allowlists and bounded request/response handling, and do not expose an unauthenticated LM Studio service to the public internet. Re-evaluate when LM Studio publishes a compatible SDK with patched validation.

The direct-browser SDK path is optional and must not be represented as production security-clean while the upstream advisory remains open.
