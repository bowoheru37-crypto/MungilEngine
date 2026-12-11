# Meta Model API — Muse Wonder Prompt Director

## Purpose

The Prompt Director turns a game concept into a structured, reusable production brief for gameplay, scenes, 2D/3D assets, animation, VFX, music, ambience, voice direction and event-based sound effects. It is a planning and prompt-generation layer. It does not render media, build a game or certify engine budgets.

The configured Meta model is `muse-wonder-1.0`. Meta is an optional text provider in the same bounded router as Gemini, Groq, Cloudflare Workers AI and OpenRouter. When a Meta credential is configured, Muse Wonder is preferred for Prompt Director requests. Gemini, Groq, Cloudflare Workers AI and OpenRouter remain fallback providers after Meta errors, timeouts or invalid output.

The Prompt Director's system instructions are assembled from the shared modality-aware prompt contracts in [`PROMPT_TEMPLATE_SYSTEM.md`](./PROMPT_TEMPLATE_SYSTEM.md) and `src/engine/promptTemplates.ts`. The JSON schema and local validator remain the source of truth for output structure; the shared templates do not add provider capabilities.

## Server-side configuration

Preferred environment variable:

```dotenv
META_MODEL_API_KEY=your_meta_model_api_key
```

Compatibility aliases accepted by the server adapter are `META_API_KEY` and `MODEL_API_KEY`. Do not use `VITE_*` for provider credentials. Never commit a real key or place it in browser storage.

The Meta adapter sends requests from the server to `https://api.meta.ai/v1/responses` with Bearer authentication, `muse-wonder-1.0`, non-streaming output and strict JSON Schema formatting. The key is not returned by the provider registry or Prompt Director API.

If a credential-like value was ever committed in `.env.example` or another tracked file and was real, rotate it with the provider. Removing a value from the latest file does not remove it from Git history.

## HTTP routes

All routes are served by the shared Express app. Vercel uses the catch-all function, while local development uses the same app factory.

- `GET /api/ai/providers?task=text` — reports configured provider metadata and implemented task routing. It returns configuration booleans only, never secrets or guessed live quota.
- `POST /api/ai/prompt-director` — accepts a bounded prompt, GenerationContext, local analysis and up to six bounded local knowledge items. It returns a locally validated production package.
- `POST /api/meta/mcp` — stateless JSON-RPC MCP endpoint exposing `mungil.meta_prompt_director`.

The Prompt Director and provider registry are browser routes: requests must come from an exact configured origin (`PUBLIC_APP_ORIGIN`, Vercel deployment origins or `BACKEND_ALLOWED_ORIGINS`). They are rate-limited and body-bounded. Same-origin browser GET requests can use the exact Referer origin when browsers omit Origin.

The Meta MCP endpoint is machine-to-machine and requires `Authorization: Bearer <MUNGIL_API_TOKEN>`. An optional `X-Meta-Api-Key` header can override the server-side Meta key for a trusted MCP client, but it does not replace the Mungil gateway token. MCP origins are separately restricted by `MCP_ALLOWED_ORIGINS`.

Origin checks are a browser/CSRF boundary, not user authentication; non-browser clients can forge Origin or Referer headers. Keep rate limits, provider quotas and production edge/WAF controls enabled. Per-instance rate limits are not distributed DDoS protection.

## Studio API key input and live prompt test

Generator Studio can select one text provider and optionally accept a per-session API key, model ID and (for Cloudflare) account ID. The key is sent in a request header to `POST /api/ai/prompt-director`; it is not stored in browser storage or project records and is not returned by the API. Switching providers clears the key, model and account fields so a credential cannot accidentally be sent to a different provider. Use HTTPS for deployed environments.

The **Test API & generate prompt pack** action is a real provider call. The Studio reports live verification only after an upstream response is extracted, parsed as JSON and accepted by the complete local `validatePromptDirectorPackage` validator. This checks current key validity, model access, quota at request time, transport and output compatibility together. It is not a guarantee of future quota or uptime.

Supported explicit text providers are Meta Model API, Google Gemini, Groq, Cloudflare Workers AI and OpenRouter. Cloudflare requires an account ID. The optional model field overrides the provider default. With server-side credentials, model overrides are restricted to the configured/default model and the provider's safe allow-list; a custom model ID is accepted only with a per-session user-supplied key. Auto mode uses server-configured credentials and the fallback chain; per-session key input is disabled in Auto mode.

The backend does not persist per-session keys. Avoid reverse-proxy request-header logging and rotate any key that may have been exposed. A user's browser developer tools can naturally inspect requests initiated by that browser, so the input is a convenience for trusted users, not a substitute for a managed secret vault in shared-device deployments.

## Resource limits

- Prompt body: 32 KiB maximum.
- Prompt: 1–4,000 Unicode code points.
- Local knowledge: up to six entries, each with bounded title/content/tags.
- Prompt Director provider routing: 24-second overall budget; the remaining time is shared across configured providers, with a 20-second cap when only one provider is configured.
- Meta MCP upstream timeout: 20 seconds.
- Meta MCP output: 256 KiB maximum.
- Prompt Director: 12 requests/minute per instance, two concurrent requests.
- Meta MCP: 10 requests/minute per instance, two concurrent requests.

Provider quota and model access remain authoritative at the upstream provider. A configured key does not prove that the account has access to the model or remaining quota.

## Studio workflow

1. Enter the original game concept and set known GenerationContext values.
2. Local Concept Intelligence analyzes intent, ambiguity, conflicts and missing details.
3. The bounded local Agent Knowledge Base retrieves relevant engine constraints and approved patterns.
4. The Prompt Director generates a structured production package.
5. The server parses and validates the complete package against the local schema before returning it.
6. Review the game pillars, mechanics, scenes, asset prompts, animation/VFX prompts, audio direction, technical constraints and open questions.
7. Apply the approved settings to Generator Studio, then use the local Forge and multi-agent pipeline to create the deterministic game blueprint and run local pre-build checks.
8. Select **Save learning locally** explicitly to store an approved pattern in the bounded browser-local knowledge snapshot.

Local learning is retrieval memory plus outcome observations, not automatic model-weight training. Raw provider output is not silently treated as trusted knowledge. The local engine and QA checks remain authoritative for compatibility and measured budgets; a prompt package is not proof that generated assets satisfy polygon, texture, memory, draw-call or audio limits.

## Verification

Run:

```bash
npm test
npm run lint
npm run build
```

Relevant regression tests include:

- `src/engine/aiProviderRegistry.test.ts`
- `src/engine/aiPromptRouter.test.ts` (including request-scoped key isolation and model override tests)
- `src/game/promptDirector.test.ts` (including playable game rules, goals and controls)
- `src/game/metaMcp.test.ts`
- `src/engine/serverHttp.integration.test.ts`

A successful local schema test does not verify live credentials or provider availability. A live test requires a valid server-side Meta key and an account with access to `muse-wonder-1.0`.

## Game prompt-generation playbook

See [GAME_PROMPT_GENERATION_PLAYBOOK.md](./GAME_PROMPT_GENERATION_PLAYBOOK.md) for the research-derived game-design contract, staged generation methodology, provider references and acceptance checklist.

## Official Meta references

- [Meta Model API overview](https://dev.meta.ai/docs/overview) — base URL, Bearer authentication, available models and Muse Wonder quickstart.
- [Meta Model API reference](https://dev.meta.ai/docs/api-reference) — request/response resources, authentication and error formats.
- [Responses API protocol](https://dev.meta.ai/docs/protocols/responses) — typed input, structured output, streaming and response lifecycle.
- [Muse Wonder model card](https://dev.meta.ai/docs/muse-wonder) — model ID, supported modalities and reasoning options.
