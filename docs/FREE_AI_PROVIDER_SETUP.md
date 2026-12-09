# Free AI provider setup for MungilEngine

Status checked: 10 December 2026. Free-tier eligibility, model availability, quotas, regional availability and data terms are controlled by each provider and can change. This guide is not a promise of unlimited or production-grade free capacity.

## Recommended order

The existing server-side provider adapters already support text requests for Gemini, Groq, Cloudflare Workers AI and OpenRouter. Keep credentials server-side; do not add `VITE_` prefixes and do not expose them to browser code.

| Role | Provider | Environment variables | Suggested free model / configuration |
|---|---|---|---|
| Primary text and multimodal-capable family | Google Gemini Developer API | `GEMINI_API_KEY`, optional `GEMINI_TEXT_MODEL` | `gemini-3.8-flash` (verify availability for the account/region) |
| Fast text/coding fallback | Groq | `GROQ_API_KEY`, optional `GROQ_TEXT_MODEL` | `openai/gpt-oss-120b` |
| Additional fallback/router | OpenRouter | `OPENROUTER_API_KEY`, optional `OPENROUTER_FREE_MODEL` | `openrouter/free` |
| Additional text + image inference | Cloudflare Workers AI | `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, optional model variables | Existing text default `@cf/meta/llama-3.3-70b-instruct-fp8-fast`; image model is separately configured |

The application has working text adapters for these four providers. Cloudflare additionally has an image-generation adapter. Do not assume that every capability advertised by a provider is implemented in MungilEngine; the provider registry distinguishes advertised capabilities from implemented tasks.

### Free-tier and privacy notes

- **Gemini:** Google AI Studio offers a free tier for selected models. The official pricing page currently lists `gemini-3.8-flash` as free of charge in the standard tier. Free-tier content may be used to improve Google's products; do not send confidential source code, credentials or private user data unless the applicable terms permit it.
- **Groq:** has a recurring free developer tier with model-specific rate and token limits. Limits differ by model and organization; check the live console before relying on a particular quota.
- **OpenRouter:** `openrouter/free` routes among currently available free models. Availability, model quality, rate limits and provider data policies vary; it is a fallback, not a guaranteed always-on capacity pool.
- **Cloudflare Workers AI:** the Free Workers plan currently includes 10,000 Neurons per day. Some newer models require paid Workers or prepaid AI Gateway credits, so do not select a paid-only model while expecting a zero-cost route.
- **Meta, Stability AI, Cerebras trials, Hugging Face paid inference, and generic trial credits:** are not treated as guaranteed recurring free capacity in this configuration. Leave their credentials unset unless account terms confirm otherwise.
- **GitHub Models:** do not rely on it as a free runtime inference provider; the referenced 2026 free-tier tracker reports the service was retired on 30 July 2026.

Official provider references:
- Gemini pricing: https://ai.google.dev/gemini-api/docs/pricing
- Gemini API key / AI Studio: https://aistudio.google.com/apikey
- Groq console and keys: https://console.groq.com/keys
- Groq rate limits: https://console.groq.com/docs/rate-limits
- OpenRouter models: https://openrouter.ai/models
- OpenRouter API keys: https://openrouter.ai/keys
- Cloudflare Workers AI overview: https://developers.cloudflare.com/workers-ai/
- Cloudflare Workers AI pricing: https://developers.cloudflare.com/workers-ai/platform/pricing/

## Vercel environment configuration

Set variables on the canonical Vercel project `mungil-engine`, not the retired/duplicate `mungil-engine-nf8k`.

| Variable | Value to configure | Target | Secret? |
|---|---|---|---|
| `GEMINI_API_KEY` | Leave empty until a real Google AI Studio key is created | Production, Preview, Development | Yes |
| `GEMINI_TEXT_MODEL` | `gemini-3.8-flash` | Production, Preview, Development | No |
| `GROQ_API_KEY` | Leave empty until a real Groq key is created | Production, Preview, Development | Yes |
| `GROQ_TEXT_MODEL` | `openai/gpt-oss-120b` | Production, Preview, Development | No |
| `OPENROUTER_API_KEY` | Leave empty until a real OpenRouter key is created | Production, Preview, Development | Yes |
| `OPENROUTER_FREE_MODEL` | `openrouter/free` | Production, Preview, Development | No |
| `CLOUDFLARE_API_TOKEN` | Leave empty until a scoped Cloudflare API token is created | Production, Preview, Development | Yes |
| `CLOUDFLARE_ACCOUNT_ID` | Leave empty until copied from the Cloudflare account | Production, Preview, Development | No |
| `CLOUDFLARE_TEXT_MODEL` | `@cf/meta/llama-3.3-70b-instruct-fp8-fast` | Production, Preview, Development | No |
| `CLOUDFLARE_IMAGE_MODEL` | Leave empty to use the code default | Production, Preview, Development | No |
| `MUNGIL_API_TOKEN` | Must be a real random secret, 32–512 UTF-8 bytes | Production, Preview, Development | Yes |
| `MUNGIL_REDIS_REST_URL`, `MUNGIL_REDIS_REST_TOKEN` | Configure only with a real Upstash Redis REST endpoint/token | Production, Preview, Development | URL: no; token: yes |

An empty API-key variable is not a credential and does not activate a provider. Prefer leaving a secret variable absent in Vercel until its genuine value is available; never enter placeholder strings such as `YOUR_KEY`, `sk-example`, or random text. Non-secret model IDs may be set immediately. The existing code treats absent/blank provider keys as not configured and does not expose credentials in the provider registry.

Do not overwrite existing `MUNGIL_API_TOKEN`, Redis credentials, Google OAuth credentials, Base44 tokens, or other unrelated secrets while adding AI providers. Keep all provider keys in encrypted/sensitive Vercel variables and server-side only.

## Existing open-source repositories worth reusing

These are source-code/SDK references, not API-key providers. Their licenses and release status should be checked at the pinned version before copying code or adding dependencies.

- Google Gen AI JavaScript/TypeScript SDK (official; already present as `@google/genai` in this project): https://github.com/googleapis/js-genai
- Groq TypeScript SDK (official provider SDK; use as a reference before adding a dependency): https://github.com/groq/groq-typescript
- Vercel AI SDK (provider-neutral TypeScript streaming/tooling; integrate only if it reduces rather than duplicates the existing router): https://github.com/vercel/ai
- Cloudflare AI examples and Workers AI ecosystem: https://github.com/cloudflare/ai

Do not import an entire agent framework or replace MungilEngine's provider registry merely to access an OpenAI-compatible endpoint. The current small HTTP adapters are already compatible with the providers above and avoid unnecessary bundle/dependency growth.

## Verification checklist

1. Create provider keys directly in each provider's official console.
2. Add only real credentials to Vercel's encrypted environment variables.
3. Keep model IDs as ordinary non-secret variables.
4. Redeploy the canonical project after environment changes.
5. Verify each provider with a small text request, confirm 429/5xx fallback behavior, and inspect logs for secret leakage.
6. Confirm quota enforcement is shared across serverless instances before treating any per-process hourly cap as a global budget.
7. Never claim a provider is live merely because its environment variable exists; verify an authenticated request succeeds.

