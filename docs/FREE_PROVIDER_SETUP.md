# Free and optional provider setup

This guide follows the environment template and adapters in the MungilEngine repository. Empty values are placeholders, not working credentials. Provider free tiers, eligibility, regions, model availability and rate limits can change.

## Providers supported by the current main-branch adapters

| Provider | Environment variables | Official console | Practical note |
| --- | --- | --- | --- |
| Google Gemini | `GEMINI_API_KEY`, optional `GEMINI_TEXT_MODEL` (`gemini-4-hydrogen`, `gemini-3.8-flash`, `gemini-3.5-flash-lite`, `gemini-helium`, `gemini-4-neon`) | https://aistudio.google.com/apikey | Free quota is limited and depends on model, region and account. Paid image/video/music/world models require billing. |
| Groq | `GROQ_API_KEY`, optional `GROQ_TEXT_MODEL` | https://console.groq.com/keys | Free developer limits are model/account dependent. |
| Cloudflare Workers AI | `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, optional `CLOUDFLARE_TEXT_MODEL` / `CLOUDFLARE_IMAGE_MODEL` | https://dash.cloudflare.com/ | Both token and account ID are required; free allocation is measured in daily Neurons. |
| OpenRouter | `OPENROUTER_API_KEY`, optional `OPENROUTER_FREE_MODEL` | https://openrouter.ai/keys | Use `openrouter/free` or another model explicitly marked free; limits vary. |
| Cerebras Inference | `CEREBRAS_API_KEY`, optional `CEREBRAS_TEXT_MODEL` | https://cloud.cerebras.ai/ | Text/coding adapter in router; recurring free developer tier depends on account limits. |
| Mistral La Plateforme | `MISTRAL_API_KEY`, optional `MISTRAL_TEXT_MODEL` | https://console.mistral.ai/ | Text/coding adapter in router; free tier depends on workspace terms. |
| Hugging Face Inference | `HF_TOKEN`, optional `HF_TEXT_MODEL` / `HF_IMAGE_MODEL` | https://huggingface.co/settings/tokens | Conditional free access depending on account credits and model availability. |
| GitHub Models | `GITHUB_MODELS_TOKEN`, optional `GITHUB_MODELS_MODEL` | https://github.com/settings/tokens | Conditional rate-limited access tied to GitHub account plan. |
| Brave Search API | `BRAVE_SEARCH_API_KEY` | https://brave.com/search/api/ | Web search adapter; free quota depends on account tier. |
| Meta model adapter | `META_MODEL_API_KEY` (preferred), legacy `META_API_KEY` / `MODEL_API_KEY`; optional model names | https://www.meta.ai/ | Do not assume a public general-purpose free API key is available to every account. |
| Stability AI images | `STABILITY_API_KEY` | https://platform.stability.ai/ | API credits and free access depend on the account; not guaranteed free. |

For the live status matrix showing which free services are already active, which remain unconfigured, and which steps require manual owner action outside Google AI Studio, see [GITHUB_ENVIRONMENTS.md — Section 8](./operations/GITHUB_ENVIRONMENTS.md#8-complete-status--manual-checklist-google-gemini-firebase-ai-studio-vercel).

## Local SDK and image backends

- `@google/genai` is declared in the Web `package.json`; `@lmstudio/sdk` is not present in the canonical Web dependency tree.
- LM Studio currently has a native Android Kotlin HTTP integration only. The Web SDK integration was retired; no Web LM Studio REST/SSE adapter is currently available. See [LM Studio integration status](./ai/LM_STUDIO_INTEGRATION.md).
- Ollama is listed in the Web provider registry for configuration visibility, but it has no accepted Web request adapter yet and is not routable as a working Web provider. A configured URL alone does not mean inference works. A future adapter must pass the Web provider contract and security tests before this guide lists it as supported.
- Stable Diffusion WebUI and ComfyUI use local/self-hosted URLs and optional workflow configuration. They are not cloud API keys and cannot be reached from Vercel when bound only to localhost/private LAN.
- Cloudflare Workers AI is the hosted image-generation adapter currently supported by the repository; Stability AI is also supported.

## Other optional integrations in .env.example

- Base44: `BASE44_API_BASE_URL`, `BASE44_APP_ID`, `BASE44_PERSONAL_ACCESS_TOKEN`. URL and App ID are public configuration; the PAT is a secret.
- Shared Redis quota backend: `MUNGIL_REDIS_REST_URL` and `MUNGIL_REDIS_REST_TOKEN`. Use a compatible Upstash Redis REST endpoint; free quota depends on the provider plan.
- Google OAuth: `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. OAuth client creation is separate from Gemini API key creation and separate from Firebase browser Google Sign-In.
- `MUNGIL_API_TOKEN` is the independent MungilEngine server-to-server gateway secret; it is not an AI provider key.

## Generate MUNGIL_API_TOKEN

Use Node.js 24+ locally:

```bash
node scripts/mungil-api-token.mjs --vercel
```

The script prints the environment-variable key and a cryptographically random value. It does not send the value to Vercel or store it in the repository. Add it directly to Vercel as a Sensitive variable. Do not commit it or paste it into chat.

## Reserved / conditional provider notes

`NVIDIA_API_KEY` and `COHERE_API_KEY` have model-routing entries in `src/engine/aiPromptRouter.ts`, but live availability and free-tier eligibility remain conditional and unverified without genuine owner-issued keys. Reserved numbered slots (`MUNGIL_T2I_*`, `MUNGIL_I2V_*`, `MUNGIL_T2V_*`, `MUNGIL_WEB_*`, `MUNGIL_APK_*`) remain inert until their task-specific adapters are implemented and verified.

## Vercel security checklist

1. Add credentials to the canonical `mungil-engine` project as **Sensitive** variables.
2. Select Production, Preview and Development only where needed.
3. Never use a `VITE_` prefix for secrets; never embed them in browser bundles or Android builds.
4. Empty values are inert placeholders. A provider activates only after a valid credential and all required configuration are supplied.
5. Redeploy after environment changes. Production API authentication fails closed while `MUNGIL_API_TOKEN` is empty.
