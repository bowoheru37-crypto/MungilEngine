# Free and optional provider setup

This guide follows the environment template and adapters in the MungilEngine repository. Empty values are placeholders, not working credentials. Provider free tiers, eligibility, regions, model availability and rate limits can change.

## Providers supported by the current main-branch adapters

| Provider | Environment variables | Official console | Practical note |
| --- | --- | --- | --- |
| Google Gemini | `GEMINI_API_KEY`, optional `GEMINI_TEXT_MODEL` | https://aistudio.google.com/apikey | Free quota is limited and depends on model, region and account. |
| Groq | `GROQ_API_KEY`, optional `GROQ_TEXT_MODEL` | https://console.groq.com/keys | Free developer limits are model/account dependent. |
| Cloudflare Workers AI | `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, optional `CLOUDFLARE_TEXT_MODEL` / `CLOUDFLARE_IMAGE_MODEL` | https://dash.cloudflare.com/ | Both token and account ID are required; usage is quota/plan dependent. |
| OpenRouter | `OPENROUTER_API_KEY`, optional `OPENROUTER_FREE_MODEL` | https://openrouter.ai/keys | Select a model explicitly marked free; model availability and limits vary. |
| Meta model adapter | `META_MODEL_API_KEY` (preferred), legacy `META_API_KEY` / `MODEL_API_KEY`; optional model names | https://www.meta.ai/ | Do not assume a public general-purpose free API key is available to every account. |
| Stability AI images | `STABILITY_API_KEY` | https://platform.stability.ai/ | API credits and free access depend on the account; not guaranteed free. |

## Local SDK and image backends

- `@google/genai` is declared in the Web `package.json`; `@lmstudio/sdk` is not present in the canonical Web dependency tree.
- LM Studio currently has a native Android Kotlin HTTP integration only. The Web SDK integration was retired; no Web LM Studio REST/SSE adapter is currently available. See [LM Studio integration status](./ai/LM_STUDIO_INTEGRATION.md).
- Ollama is listed in the Web provider registry for configuration visibility, but it has no accepted Web request adapter yet and is not routable as a working Web provider. A configured URL alone does not mean inference works. A future adapter must pass the Web provider contract and security tests before this guide lists it as supported.
- Stable Diffusion WebUI and ComfyUI use local/self-hosted URLs and optional workflow configuration. They are not cloud API keys and cannot be reached from Vercel when bound only to localhost/private LAN.
- Cloudflare Workers AI is the hosted image-generation adapter currently supported by the repository; Stability AI is also supported.

## Other optional integrations in .env.example

- Base44: `BASE44_API_BASE_URL`, `BASE44_APP_ID`, `BASE44_PERSONAL_ACCESS_TOKEN`. URL and App ID are public configuration; the PAT is a secret.
- Shared Redis quota backend: `MUNGIL_REDIS_REST_URL` and `MUNGIL_REDIS_REST_TOKEN`. Use a compatible Upstash Redis REST endpoint; free quota depends on the provider plan.
- Google OAuth: `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. OAuth client creation is separate from Gemini API key creation.
- `MUNGIL_API_TOKEN` is the independent MungilEngine server-to-server gateway secret; it is not an AI provider key.

## Generate MUNGIL_API_TOKEN

Use Node.js 24+ locally:

```bash
node scripts/mungil-api-token.mjs --vercel
```

The script prints the environment-variable key and a cryptographically random value. It does not send the value to Vercel or store it in the repository. Add it directly to Vercel as a Sensitive variable. Do not commit it or paste it into chat.

## Reserved provider placeholders

`NVIDIA_API_KEY` and `COHERE_API_KEY` are listed in `.env.example` and may be stored in Vercel for later use, but the current main-branch provider registry/router does not consume them. Adding a key alone will not activate either provider. An adapter, model routing, tests and provider quota/privacy checks must be merged first.

## Vercel security checklist

1. Add credentials to the canonical `mungil-engine` project as **Sensitive** variables.
2. Select Production, Preview and Development only where needed.
3. Never use a `VITE_` prefix for secrets; never embed them in browser bundles or Android builds.
4. Empty values are inert placeholders. A provider activates only after a valid credential and all required configuration are supplied.
5. Redeploy after environment changes. Production API authentication fails closed while `MUNGIL_API_TOKEN` is empty.
