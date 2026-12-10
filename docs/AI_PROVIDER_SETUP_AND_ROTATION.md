# AI Provider Setup and Rotation Catalog

**Last verified:** 10 December 2026 (Asia/Jakarta). Provider pricing, free allocations, model IDs, regional availability and data terms change frequently. This guide separates current main-branch adapters from candidate providers and unimplemented rotation plans.

## 1. Current runtime truth

| Task | Current main-branch implementation | Status boundary |
|---|---|---|
| Text / coding | Google Gemini, Groq, Cloudflare Workers AI, OpenRouter and local LM Studio; additional registry metadata exists for NVIDIA NIM, Cohere and Meta Model API | The structured text router applies `MUNGIL_AI_FREE_ONLY` by default and only permits reviewed model IDs. Registry metadata alone does not prove a provider/model is callable. |
| Text-to-image | Cloudflare Workers AI, Stability AI, local fast raster, Stable Diffusion WebUI and ComfyUI | Cloudflare/Stability are hosted adapters; local providers require their own configured endpoint. |
| Video generation | Gemini Omni `gemini-omni-1.2-flash` through the Mungil video-job contract | This is the implemented video route; it is not a generic I2V/T2V provider pool. |
| Web search | No Brave Search adapter is merged to main | Brave Search is proposed in PR #287, but that PR is blocked by missing route authentication/rate limits and stale server hardening. |
| Pollinations image | No Pollinations image adapter is merged to main | Proposed in PR #287; do not count its reserved key slot as a live integration. |
| Image-to-video / text-to-video pools | No generic multi-provider pool | Candidate catalog only; provider-specific asynchronous job, polling, cancellation and artifact contracts are still required. |
| APK creation | Text providers can assist with code; GitHub Actions/Gradle performs compilation and tests | An LLM credential is not an APK build runner or signing credential. |

**Canonical implementation status:** see [Roadmap and Status](ROADMAP_AND_STATUS.md) and [Mungil AI Development Center](ai/MUNGIL_AI_DEVELOPMENT_CENTER.md). Do not mark a provider live because its environment key exists; require a successful authenticated request and exact provider contract tests.

## 2. Free-tier and cost classification

| Provider | Current access classification | Practical guardrail |
|---|---|---|
| Google Gemini Developer API | Selected models, including `gemini-3.8-flash`, have a free tier in the current official pricing table | Free-tier terms and data handling differ from paid usage. Do not send confidential source, credentials or private user data without checking the applicable terms. |
| Groq | Free developer access with model- and organization-specific request/token limits | Read the live organization limits page; do not hard-code one account's quota as universal. |
| OpenRouter `openrouter/free` | Free-model router with changing model availability and strict free-plan rate limits | The current free plan documents 50 requests/day; free model variants have additional per-model limits. Availability is not an SLA. |
| Cloudflare Workers AI | Free Workers allocation of 10,000 Neurons/day; usage above that requires a paid Workers plan, and some models require paid billing | Select only models eligible for the free allocation; check daily usage and model-specific restrictions. |
| Brave Search API | No standalone free plan. Each Search plan currently receives $5 monthly credits; at $5/1,000 Search requests this is approximately 1,000 requests/month before the credit is exhausted | A payment method is required to activate a plan. Set an explicit usage limit; do not describe it as unlimited or guaranteed zero-cost search. |
| Pollinations | Conditional, account/model-specific Pollen credits; some models are marked paid-only | Not guaranteed free. Check the live model catalogue and account balance before enabling image generation. |
| Stability AI, Replicate, fal.ai, Hugging Face Inference Providers, Segmind, Novita, DeepInfra, Together and video vendors | Paid, trial or account-dependent unless the current provider dashboard proves otherwise | Keep keys absent until an owner approves the spend and a reviewed adapter exists. |
| GitHub Models | Retired on 30 July 2026 | Do not use it as a runtime inference provider. |

The `MUNGIL_AI_FREE_ONLY=true` setting is implemented by the structured **text** router. It does not govern image or video generation. Image/video providers may consume credits even when the text router is in free-only mode.

## 3. Candidate task pools — not active rotation

The Vercel project has 50 empty sensitive credential slots, grouped as follows:

| Task pool | Reserved key pattern | Current state |
|---|---|---|
| Text-to-image (T2I) | `MUNGIL_T2I_01_API_KEY` … `MUNGIL_T2I_10_API_KEY` | Empty placeholders; Cloudflare and Stability have separate canonical keys/adapters. Pollinations slot 02 is not consumed by main. |
| Image-to-video (I2V) | `MUNGIL_I2V_01_API_KEY` … `MUNGIL_I2V_10_API_KEY` | Empty placeholders; no generic pool adapter. |
| Text-to-video (T2V) | `MUNGIL_T2V_01_API_KEY` … `MUNGIL_T2V_10_API_KEY` | Empty placeholders; no generic pool adapter. |
| Text-to-web (WEB) | `MUNGIL_WEB_01_API_KEY` … `MUNGIL_WEB_10_API_KEY` | Empty placeholders; Brave Search slot 01 is proposed in PR #287 but not consumed by main. |
| Text-to-APK (APK) | `MUNGIL_APK_01_API_KEY` … `MUNGIL_APK_10_API_KEY` | Empty placeholders; this pool represents code-generation providers, not build executors. |

The Vercel project also has `MUNGIL_AI_ROTATION_ENABLED=false` and a `MUNGIL_AI_ROTATION_CATALOG` metadata value. **Neither variable is read by current main-branch runtime code.** They are configuration metadata, not a runtime safety switch or an implemented rotation engine. The 50 empty slots are not 50 active integrations. They were not added to `.env.example` because no current adapter consumes most of them.

Do not duplicate canonical provider credentials into numbered slot variables. For example, current Cloudflare and Stability adapters use their existing `CLOUDFLARE_*` and `STABILITY_API_KEY` variables.

## 4. Provider-specific notes

### Text providers

- **Gemini:** the current official pricing page lists `gemini-3.8-flash` as free of charge in the free tier. Paid-tier prices and data terms differ; recheck before changing models or sending sensitive inputs.
- **Groq:** model limits are expressed in requests/minute, requests/day, tokens/minute and tokens/day; limits are organization-scoped and can differ by account.
- **OpenRouter:** `openrouter/free` selects among currently available free models. The free plan is rate-limited and model availability can change between requests.
- **Cloudflare Workers AI:** the free allocation is 10,000 Neurons/day; some newer models require paid billing or prepaid AI Gateway credits.
- **LM Studio:** a self-hosted/local endpoint, not a hosted free API key. Its availability depends on the user's device and local model resources.

### Image providers

- Cloudflare Workers AI and Stability AI are the current hosted image adapters in main.
- Pollinations' current model catalogue exposes model-specific `paid_only` and Pollen pricing metadata. For example, model availability does not imply zero-cost use. The proposed PR #287 adapter must remain conditional and must not be described as a guaranteed free provider.
- Keep paid-only models out of automatic selection unless an explicit cost-approval policy is implemented.

### Web search providers

- Brave Search is a candidate primary provider, not yet integrated in main. The current Search plan has $5 monthly credits and a $5/1,000 request price; it is not a standalone free plan.
- Tavily, Exa, Serper, SerpApi, Firecrawl, Jina, Google Programmable Search, You.com and Perplexity are candidate adapters only. Their schemas, source rights, attribution, retention and pricing differ.
- Do not rotate to another provider to bypass a provider's terms, quota or data-retention restrictions. Brave's official API help currently prohibits retaining API data unless separately authorized; design storage accordingly.

### Video and APK

- The existing Gemini Omni video route is a bounded asynchronous job contract. A future provider pool needs provider-specific submit/poll/cancel, idempotency, signed artifact delivery, retention and spend controls.
- Text-to-APK providers only generate or modify source code. Gradle compilation, tests and signing remain a separate CI/build-executor workflow. Keystore material must stay in GitHub Actions secrets and never enter model prompts.

## 5. Rotation prerequisites

Keep provider-pool rotation unimplemented until all of these gates pass:

1. A reviewed adapter exists for the exact task and model, with bounded request/response sizes and strict input/output validation.
2. Shared quota, spend, health and circuit-breaker state is persisted in Redis/Upstash; process-local memory is not global across Vercel instances.
3. Retry logic honors provider `Retry-After`/reset headers, uses bounded exponential backoff with jitter, and retries only transient 429/5xx/network/timeout conditions.
4. Do not retry malformed requests, unsupported models, content/safety rejections or bad credentials. Do not use rotation to bypass an exhausted budget.
5. Add per-user and per-provider quotas, concurrency limits, idempotency, job cancellation, cost ceilings and operator alerts.
6. Add exact-head unit/integration/security tests and live smoke tests using owner-approved credentials; live tests may consume credits.
7. Keep all keys server-side. Never use `VITE_*` prefixes or expose secrets through status/health/provider-registry responses.

## 6. Environment setup

- Create credentials only in the provider's official console.
- Add only genuine credentials to encrypted Vercel variables. Do not set fake placeholders.
- Keep `MUNGIL_API_TOKEN`, Redis/Upstash and provider secrets separate; never overwrite unrelated OAuth, Base44 or application credentials.
- Keep `MUNGIL_AI_FREE_ONLY=true` unless paid text usage is explicitly approved and provider billing controls are configured.
- For image/video, require a separate explicit cost approval; text free-only mode does not protect these routes.
- Redeploy the canonical project after environment changes and verify an authenticated request, provider health, quota behavior and logs without exposing secrets.

At the 10 December audit, `MUNGIL_API_TOKEN`, `MUNGIL_REDIS_REST_URL` and `MUNGIL_REDIS_REST_TOKEN` were empty on the canonical Vercel project. See [Backend and Vercel Operations](BACKEND_AND_VERCEL.md) and [Roadmap and Status](ROADMAP_AND_STATUS.md) for the live release blockers.

## 7. Official references

- Gemini model and pricing: https://ai.google.dev/gemini-api/docs/models and https://ai.google.dev/gemini-api/docs/pricing
- Groq rate limits and billing: https://console.groq.com/docs/rate-limits and https://console.groq.com/docs/billing-faqs
- OpenRouter free models and pricing: https://openrouter.ai/collections/free-models and https://openrouter.ai/pricing/
- Cloudflare Workers AI pricing: https://developers.cloudflare.com/workers-ai/platform/pricing/
- Brave Search API pricing and data-retention guidance: https://brave.com/search/api/ and https://api-dashboard.search.brave.com/documentation/resources/help-feedback
- Pollinations API and live model catalogue: https://gen.pollinations.ai/docs and https://gen.pollinations.ai/image/models
- GitHub Models retirement notice: https://github.blog/changelog/2026-07-30-github-models-is-now-retired/
- Google Gen AI JS/TS SDK: https://github.com/googleapis/js-genai
- Groq TypeScript SDK: https://github.com/groq/groq-typescript
- Vercel AI SDK: https://github.com/vercel/ai
- Cloudflare Workers AI examples: https://github.com/cloudflare/ai
