# Google AI Studio Integration for MungilEngine

## Purpose and connection model

Google AI Studio is the connected authoring workspace for the MungilEngine repository. The project is linked to `bowoheru37-crypto/MungilEngine` through GitHub Sync. This is a source-control connection; it is not, by itself, a runtime Gemini API connection.

Use the two connections for distinct jobs:

- **AI Studio ↔ GitHub Sync:** edit, inspect and iterate on the repository. Keep the default branch and selected working branch explicit; review diffs and CI before merging.
- **MungilEngine server ↔ Gemini Developer API:** execute Gemini-backed prompt-generation requests using the server-side `GEMINI_API_KEY`. Configure it in AI Studio Secrets/Environment Variables for the AI Studio runtime, and in the hosting provider's secret manager for deployed backends. Never place the key in `VITE_*`, browser storage, source code, prompts, logs or committed files.

AI Studio can open the connected project here: https://aistudio.google.com/

Repository: https://github.com/bowoheru37-crypto/MungilEngine

## Existing implementation (verified against repository source)

- `package.json` already declares `@google/genai` (currently `^3.7.0` on the prompt-template branch).
- `server.ts` already imports `GoogleGenAI` and uses the Gemini SDK's `ai.models.generateContent()` path for an existing Gemini-backed operation.
- `src/engine/aiProviderRegistry.ts` registers Google Gemini with `GEMINI_API_KEY`; its implemented task is structured text. Do not treat advertised Gemini multimodal capabilities as implemented Mungil adapters.
- `src/engine/aiPromptRouter.ts` is the existing bounded provider-routing surface. Reuse it for text generation and failover rather than creating another provider registry.
- `src/engine/gameSpecV2.ts`, `src/engine/promptDirector.ts`, `src/engine/gameProductionCompiler.ts` and `src/engine/generatorQa.ts` own the canonical game intent, structured production brief, task compilation and local quality gates.
- `src/engine/promptTemplates.ts` (on the prompt-template feature branch) is the shared modality-specific prompt contract. Keep it provider-neutral.
- `docs/ai/MUNGIL_AI_DEVELOPMENT_CENTER.md` and `.env.example` define provider routing and server-side credential policy.

Do not add a second GameSpec, Prompt Director, prompt registry, provider router or orchestration pipeline.

## Recommended end-to-end workflow

1. **Capture intent.** Preserve the user's original brief verbatim, explicit choices, exclusions, language and target platform.
2. **Local analysis first.** Run deterministic parsing and build GameSpec v2. Use reversible assumptions for non-blocking ambiguity; ask only for a truly blocking missing decision.
3. **Prompt Director.** Request a bounded, schema-constrained production package through the existing provider router. Keep Gemini optional and allow existing configured providers/local fallback.
4. **Validate before compile.** Parse and validate schema, semantic invariants, enum values, references, asset IDs, budgets and contradictions locally. Treat model JSON as untrusted even when structured output is requested.
5. **Compile only needed tasks.** Use the matching prompt profile (game-design, image, sprite, texture, model3d, animation, VFX, music, ambience, voice, SFX, video or repair). Do not attach every modality instruction to every request.
6. **Generate/import assets.** Dispatch to the adapter that actually exists for the requested modality. A prompt task is not proof that an asset has been generated.
7. **Verify artifacts.** Check MIME/signature, dimensions, file size, format, provenance/license metadata, engine importability and asset references.
8. **Build and play.** Run the production compiler, deterministic gameplay checks and playable-slice tests. AI is an authoring-time capability; generated games must run without a live provider.
9. **Repair narrowly.** Use failure evidence, identify root cause, patch only affected artifacts and cap repair attempts. Never regenerate the entire project for a local defect.
10. **Measure.** Compare prompt revisions against the same versioned golden corpus and record model/provider, SDK version, engine SHA, settings, device, latency, cost, schema/semantic pass rates, compile rate, playable pass rate and repair count.

## Gemini SDK policy

Use the official TypeScript/JavaScript SDK `@google/genai`; do not introduce the legacy `@google/generative-ai` package.

The official SDK currently recommends the **Interactions API** (`ai.interactions.create()`) for new text/agent workflows. It supports multi-turn state, streaming, tools, structured output and multimodal inputs/outputs. The existing `generateContent` API remains supported. Therefore:

- Keep existing production routes stable until a migration is justified by a feature gap or measurable benefit.
- For a new Gemini workflow, evaluate Interactions API behind the existing router/provider boundary.
- Preserve the existing JSON schema and local validators. Structured output reduces formatting failures; it does not replace domain validation.
- Keep tool/function calls behind explicit server-side allowlists and validated argument schemas. Model output must never directly authorize arbitrary file, shell, network or GitHub mutations.
- Use fixed, reviewed model IDs from server configuration/allowlists; do not accept arbitrary browser-supplied model IDs.
- Apply bounded request timeouts, concurrency/rate limits, response-size limits, retry only transient failures with bounded backoff, and fail over only to providers that implement the requested task.
- Keep the API key server-side. Browser access to Gemini with a raw key is not the production architecture for MungilEngine.

The installed range `^3.7.0` may resolve to a later compatible 3.x release through the lockfile. Before using newer SDK APIs, verify the actual lockfile resolution and update package/lock files together in a dedicated dependency change. Do not infer installed version from the semver range.

## AI Studio Secrets / environment checklist

For Gemini text planning, the canonical server-side variable is:

- `GEMINI_API_KEY` — API key created in AI Studio. Keep the value secret.

Optional model selection is documented in `.env.example` as `GEMINI_TEXT_MODEL`; verify the route reads it before relying on it. Other names visible in AI Studio's environment-variable dialog (Groq, NVIDIA, Cohere, OpenRouter, Cloudflare, Meta, and Mungil-specific video settings) belong to separate adapters/features. Populate only variables for services you have enabled and intend to use. A variable being present in the form does not prove that its provider adapter is implemented or that the account has quota.

Do not rename variables based only on the UI's clipped labels. Use the exact full variable names in `.env.example` and the provider registry. Never paste values into a prompt for the AI Studio assistant.

## GitHub Sync operating procedure

- Treat `main` as the stable integration branch.
- Work on a named feature branch; do not let AI Studio and a separate GitHub automation edit the same file/branch concurrently.
- Before edits, refresh the repository state and inspect open PRs and their base/head branches.
- Avoid force-pushes and broad rewrites. Keep each change focused and reviewable.
- After AI Studio edits, inspect the changed-file list and diff; confirm no secrets, generated build output, lockfile churn or unrelated formatting changes were introduced.
- Run the relevant tests, then `npm run lint`, `npm test` and `npm run build` when practical. Record skipped checks explicitly.
- Merge stacked PRs in dependency order; never assume an open draft PR is already on `main`.
- Recheck GitHub Sync status after committing or switching branches. A green sync indicator means source sync, not that tests pass or a deployed backend has the new code.

## Research references and adoption notes

| Reference | What to reuse | Boundary |
|---|---|---|
| [Google AI Studio](https://aistudio.google.com/) | Connected coding workspace and Gemini API key management | Workspace sync is distinct from runtime API authentication |
| [Google Gen AI JS SDK](https://github.com/googleapis/js-genai) | Official TypeScript SDK and supported API surface | Use `@google/genai`; avoid legacy SDKs |
| [SDK documentation](https://googleapis.github.io/js-genai/) | Interactions, streaming, structured output, files, tools and model configuration | Verify API/model availability against current docs and account |
| [Google AI Studio getting started](https://aistudio.google.com/docs/get-started) | API key and Gemini Developer API setup | Keep key server-side |
| [Google Gemini AI Studio repository template](https://github.com/google-gemini/aistudio-repository-template) | Minimal GitHub-connected AI Studio repository pattern | Template is not a replacement for Mungil architecture |
| [OpenGame](https://github.com/silentlamp/opengame) | Game-specific agentic workflow, reusable template/debug skills and cross-file integration validation | Adapt its lessons; do not transplant a second orchestrator |
| [Agentic Game Builder](https://github.com/sampro14/agentic-game-builder) | Clarify → structured plan → build → validate → bounded repair | Mungil's GameSpec and compiler remain canonical |
| [Swipi Engine](https://github.com/Citronetic/swipi-engine) | Archetype classification, GDD, assets, wiring and build verification | Its Phaser assumptions do not define Mungil runtime capabilities |
| [Langfuse golden dataset guide](https://github.com/langfuse/langfuse-docs/blob/main/content/resources/engineering/golden-dataset-evaluation.mdx) | Versioned golden prompts and comparative evaluation | Adopt dataset/evaluation concepts without requiring Langfuse |

## Acceptance gates

A change is ready only when all applicable gates pass:

- [ ] No second provider registry, prompt framework, GameSpec or orchestrator was introduced.
- [ ] Original brief and hard constraints survive the entire pipeline.
- [ ] Structured output is parsed and validated locally.
- [ ] Prompt tasks map to implemented providers and valid artifact contracts.
- [ ] Asset import and project references are validated before staging.
- [ ] Repair is evidence-based, minimal and bounded.
- [ ] Golden prompt regressions include Indonesian and English, unusual mechanics, ambiguity, conflicting requirements, injection attempts and low-end Android targets.
- [ ] Provider failures/timeouts/rate limits do not break deterministic offline planning or gameplay.
- [ ] Secrets are absent from browser bundles, logs, prompts, commits and test fixtures.
- [ ] Performance and quality claims are backed by repeatable measurements.

## Known limitation

This document records the integration contract and research findings. It does not claim that AI Studio secrets were populated, a live Gemini request was executed, the account has quota, or every multimodal provider is connected. Those require explicit configuration and live verification in the relevant environment.

## Procedural workflow references and adoption policy

For multi-step generation, use the existing MungilEngine production compiler, dependency graph and Multi-Agent Studio as canonical owners. The detailed source audit and staged adoption plan are in [Procedural Workflow Reference and Adoption Standard](PROCEDURAL_WORKFLOW_REFERENCE_ADOPTION.md).

The reviewed external source code provides targeted patterns:
- Temporal TypeScript SDK (MIT): durable activity/workflow semantics, retry, idempotency and recovery. Its worker runtime is Node-specific and is not a browser/Android dependency.
- LangGraph.js (MIT): graph/checkpoint and interrupt/resume approval patterns. Do not add a second orchestrator.
- Google Lightflow (Apache-2.0): declarative DAG validation and dry-run; relatively new, research only until maturity/security review.
- Promptfoo (MIT): optional CI prompt evaluation and red-team harness, not shipped runtime.
- OpenTelemetry: adopt semantic event/trace/metric naming and redaction discipline before considering an SDK.
- Ajv (MIT): conditional only if an actual JSON Schema compatibility gap exists; do not duplicate current validators.
- OpenWOP: protocol comparison only; no interoperability or production adoption is implied.

No external workflow framework is approved as a runtime dependency by this document. Copy source only after pinning the exact commit and reviewing license, notices, dependencies, security and runtime compatibility.

**Historical procedural audit finding — corrected:** the draw-call feedback path previously rewrote the estimate and pass flag without proving the scene/runtime had been optimized. PR #388 merged at `bab9cf2dac3055efde87e422bca8ffb2592524e5` prevents that false pass and adds regression tests. It does not implement real scene optimization, durable orchestration or runtime draw-call measurement; those remain tracked in [Issue #386](https://github.com/bowoheru37-crypto/MungilEngine/issues/386).

