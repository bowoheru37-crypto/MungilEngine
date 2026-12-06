# Muse Wonder Prompt Director

## Purpose

The Prompt Director turns a user's game concept into a structured, reusable production brief for gameplay, scenes, 2D/3D assets, animation, VFX, music, ambience, voice direction and event-based sound effects. It is a planning and prompt-generation layer; it does not itself render images, synthesize audio or build a playable game.

## Configuration

Set \`MODEL_API_KEY\` in the server runtime environment. Do not use a \`VITE_*\` variable, embed the key in React code, commit a real key, or expose it in browser requests.

For local development, copy the empty variable from \`.env.example\` into a private local \`.env\` file:

\`\`\`dotenv
MODEL_API_KEY=your_meta_model_api_key
\`\`\`

For deployment, configure the same name as a server-side secret/environment variable in the hosting platform. Restart/redeploy the server after changing it. \`GET /api/health\` reports only whether the key is configured; it never returns the key.

Meta Model API requests are sent by the Express server to \`https://api.meta.ai/v1/responses\` using \`muse-wonder-1.0\`, \`stream: false\`, high reasoning effort and strict JSON Schema output. The API key never reaches the browser.

## ChatGPT Plugin Creator / MCP connection

Vercel's Vite deployment does not execute the Express `server.ts` routes automatically. The deployable Node Function entrypoints live under `api/`:

- `GET /api/health` reports configuration presence only.
- `POST /api/ai/prompt-director` serves the Generator Studio prompt director.
- `POST /api/meta/mcp` exposes the `mungil.meta_prompt_director` MCP tool over stateless Streamable HTTP.

For Plugin Creator, connect to `https://<MungilEngine-deployment>/api/meta/mcp` using Streamable HTTP and API-key authentication with the custom header `X-Meta-Api-Key`. Enter the Meta Model API key in the plugin's secure connection flow. The backend forwards it to Meta as a Bearer token; it is not written to the repository, browser bundle, or plugin manifest. The server applies a 10-request/minute per-client limit, a two-request concurrency cap, a 45-second provider timeout, bounded request/response sizes and local schema validation.

The existing Studio REST endpoint continues to prefer server-side `MODEL_API_KEY` and supports the existing Vercel secret alias `mungil_production_meta`. Do not set either key as a `VITE_*` variable.

## Studio workflow

1. Enter the original game concept and set any known GenerationContext values.
2. The existing deterministic local Concept Intelligence analyzes intent, ambiguity, conflicts and missing details.
3. The local Agent Knowledge Base retrieves relevant engine constraints and approved patterns. A bounded selection is sent with the prompt and current settings.
4. Muse Wonder returns the production package. The server parses it and validates the complete structure against the local schema before returning it to the UI.
5. Review the game pillars, mechanics, scene plan, asset prompts, animation/VFX prompts, audio direction, technical constraints and open questions.
6. Apply the approved package to the current Generator Studio. Only enumerated GenerationContext values are mapped into the project settings.
7. Use the existing local Forge and multi-agent pipeline to create the deterministic game blueprint and run local pre-build checks.
8. Explicitly choose **Save learning locally** to add an approved pattern to the bounded browser-local knowledge snapshot.

## Learning model and boundaries

Local AI learning here means retrieval memory plus outcome observations—not automatic model-weight training. Approved prompt patterns are stored in \`localStorage\` under \`mungil.agent-knowledge.v1\`, with the existing entry/byte/tag budgets and schema validation. The app imports that snapshot at startup and retrieves relevant entries for later prompt requests. A user must explicitly save the pattern; raw provider output is not silently treated as trusted knowledge.

The local analyzers and deterministic engine checks remain authoritative for engine settings, compatibility and measured budgets. Muse Wonder suggestions are not proof that a generated asset meets polygon, texture, memory, draw-call or audio limits. Generated media must be created by an appropriate media generator, imported, inspected and validated in the existing asset workflow.

## Security and reliability

- The server accepts a bounded prompt and a small allow-listed subset of local context and knowledge.
- The endpoint uses the existing optional Mungil bearer-token middleware, a dedicated rate limiter, a bounded AI concurrency slot, a request timeout and no-store response headers.
- Provider response bodies are not echoed to clients on upstream errors.
- The output is parsed as JSON and locally schema-validated before it is exposed to the UI.
- Keep \`MUNGIL_API_TOKEN\` configured when the service is exposed beyond a private single-user development environment.
- Muse Wonder availability, rate limits and preview behavior remain subject to the provider account and current API terms.

## Verification

Run:

\`\`\`bash
npm test
npm run lint
npm run build
\`\`\`

The prompt-director regression suite is \`src/game/promptDirector.test.ts\`. A successful local schema test does not verify live API credentials or provider availability. A live integration check requires a valid server-side \`MODEL_API_KEY\`.


## Multi-provider capability registry

The server-side registry exposes provider configuration and provider-advertised capabilities through `GET /api/ai/providers` (optional `?task=` filter), in both Vercel Functions and the Express development server. It reports only whether server-side environment variables are present; it never returns key values and does not claim that an upstream quota is available. The `implementedTasks` field is the authoritative list of tasks with a working Mungil adapter.

Supported task categories currently registered:

- Text and coding: Gemini, Groq, OpenRouter, Meta; Cloudflare Workers AI where a compatible model is enabled.
- Vision: Gemini, Cloudflare Workers AI, and compatible OpenRouter models.
- Image generation: Cloudflare Workers AI.
- Speech-to-text: Gemini, Groq and Cloudflare Workers AI.
- Text-to-speech: Gemini, Groq and Cloudflare Workers AI.
- Realtime audio: Gemini.

Configure server-side secrets only: `GEMINI_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY`, `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, and the existing Meta variables. Never use `VITE_*` for provider credentials.

The Prompt Director REST function and Express development route use the same structured text router. Routing order is Gemini, Groq, Cloudflare Workers AI, OpenRouter, then Meta. Each response is locally schema-validated; upstream errors, invalid output and exhausted provider access trigger fallback. Gemini authentication uses the `x-goog-api-key` header. Provider-advertised capabilities are kept separate from `implementedTasks`: at this revision, only text generation has a Mungil request adapter. Image generation, vision input, speech-to-text, text-to-speech, realtime audio and coding-agent execution are not yet routed through this hub. Daily quota counters also require shared persistent storage. A configured key does not prove model access or remaining quota. Check current free-tier limits and data handling in each provider's official dashboard and terms before production routing.

Run `npm test`, `npm run lint`, and `npm run build` before merging.
