# MungilEngine: 5 x 10 AI provider credential and rotation catalog

**Status:** environment slots and catalog metadata provisioned on Vercel project `mungil-engine`. Runtime rotation is deliberately disabled (`MUNGIL_AI_ROTATION_ENABLED=false`). This is not a claim that 50 provider integrations or credentials are live.

## Important distinction: free access vs API availability

An API endpoint existing does not mean it is free. Providers below are classified as recurring free quota, free-tier/conditional credits, trial/account-dependent, or paid. Do not describe all 50 as free. Image/video generation commonly requires credits or payment. In particular, video APIs have no reliable ten-provider recurring-free pool; Pollinations offers a unified API but its current video catalog/balance rules must be checked, and video credits may need to be earned or purchased. The catalog is a candidate list, not an assurance of a free request.

## Five task pools

Each category has one candidate primary and nine candidates in ordered backup slots. The API key env slots are blank and therefore disabled until the account owner adds a genuine provider credential.

### 1. Text-to-image (T2I)

| Role | Provider | Model candidate | Access |
|---|---|---|---|
| Primary | Cloudflare Workers AI | `@cf/black-forest-labs/flux-2-klein-4b` | Recurring free allocation, shared 10,000 Neurons/day; model-specific limits apply |
| Backup 1 | Pollinations | `black-forest-labs/flux.1-schnell` | Conditional credits / free legacy endpoints; check current key balance |
| Backup 2 | Stability AI | `stable-image-core` | Starter credits may be account-dependent / one-time |
| Backup 3 | Replicate | `black-forest-labs/flux-schnell` | Trial or paid |
| Backup 4 | fal.ai | `fal-ai/flux/schnell` | Pay-as-you-go |
| Backup 5 | Hugging Face Inference Providers | `black-forest-labs/FLUX.1-schnell` | Free accounts have no included inference-provider credits |
| Backup 6 | Segmind | `segmind/SSD-1B` | Trial/account-dependent |
| Backup 7 | Novita AI | `sdxl` | Trial/account-dependent |
| Backup 8 | DeepInfra | `black-forest-labs/FLUX-1-schnell` | Pay-as-you-go / account-dependent |
| Backup 9 | Together AI | `black-forest-labs/FLUX.1-schnell` | Trial/account-dependent |

Current MungilEngine adapter support: Cloudflare Workers AI and Stability AI. Pollinations and other candidates need their own adapter and contract tests before activation.

### 2. Image-to-video (I2V)

| Role | Provider | Model candidate | Access |
|---|---|---|---|
| Primary | Pollinations | Current catalog video model | Conditional credits; do not assume unlimited free video |
| Backup 1 | Runway API | `gen4_turbo` | Pay-as-you-go |
| Backup 2 | fal.ai | Kling image-to-video endpoint | Pay-as-you-go |
| Backup 3 | Replicate | Kling image-to-video model | Pay-as-you-go |
| Backup 4 | Luma Dream Machine API | `ray-2` | Account-dependent |
| Backup 5 | MiniMax | `video-01` | Account-dependent |
| Backup 6 | PixVerse API | `v5` | Account-dependent |
| Backup 7 | Alibaba Cloud Model Studio | `wan2.2-i2v` | Account-dependent |
| Backup 8 | Google Veo API | `veo-3.1` | Paid-tier / account entitlement |
| Backup 9 | BytePlus ModelArk | `seedance-2.0` | Account-dependent |

### 3. Text-to-video (T2V)

| Role | Provider | Model candidate | Access |
|---|---|---|---|
| Primary | Pollinations | Current catalog video model | Conditional credits; check balance and video endpoint support |
| Backup 1 | Google Veo API | `veo-3.1` | Paid-tier / account entitlement |
| Backup 2 | Runway API | `gen4_turbo` | Pay-as-you-go |
| Backup 3 | fal.ai | Kling text-to-video endpoint | Pay-as-you-go |
| Backup 4 | Replicate | Kling text-to-video model | Pay-as-you-go |
| Backup 5 | Luma Dream Machine API | `ray-2` | Account-dependent |
| Backup 6 | MiniMax | `video-01` | Account-dependent |
| Backup 7 | PixVerse API | `v5` | Account-dependent |
| Backup 8 | Alibaba Cloud Model Studio | `wan2.2-t2v` | Account-dependent |
| Backup 9 | BytePlus ModelArk | `seedance-2.0` | Account-dependent |

Current MungilEngine video route uses Google's Gemini Interactions API with `gemini-omni-1.2-flash`. The I2V/T2V slots above do not replace that adapter and are not wired into the current route. A video job is asynchronous and must keep provider-specific polling, cancellation, signed media delivery, and idempotency semantics; a generic chat-completions fallback is not safe.

### 4. Text-to-web (WEB)

| Role | Provider | API | Access |
|---|---|---|---|
| Primary | Brave Search API | Web Search | Published free tier: 2,000 queries/month at the time of this review |
| Backup 1 | Tavily | Search | Free tier / usage cap; verify dashboard |
| Backup 2 | Exa | Search | Free credits / usage cap; verify dashboard |
| Backup 3 | Serper | Google Search API | Free trial quota / verify dashboard |
| Backup 4 | SerpApi | Google Search API | Free monthly quota / verify dashboard |
| Backup 5 | Firecrawl | Search and scrape | Free credits / verify dashboard |
| Backup 6 | Jina AI | Reader / search tools | Free allowance and rate limits vary |
| Backup 7 | Google Programmable Search Engine | Custom Search JSON API | Free quota is limited; requires a Search Engine ID (`GOOGLE_CSE_ID`) in addition to the key |
| Backup 8 | You.com Search API | Search | Account/plan dependent |
| Backup 9 | Perplexity Search API | Search | Paid or promotional access; do not assume free |

Search providers return different result schemas, licenses, attribution requirements, and storage rights. Normalize results and preserve source URLs/timestamps. Do not rotate to another provider to bypass provider terms or data-access restrictions.

### 5. Text-to-APK (APK)

This pool means **AI code-generation providers** that can help create or modify Android project files. It does not mean those LLM providers compile APKs themselves.

| Role | Provider | Model candidate | Access |
|---|---|---|---|
| Primary | Google Gemini | `gemini-3.8-flash` | Gemini Developer API free tier for selected models |
| Backup 1 | Groq | `openai/gpt-oss-120b` | Recurring free developer tier with model limits |
| Backup 2 | OpenRouter | `openrouter/free` | Conditional free-model availability |
| Backup 3 | Cloudflare Workers AI | `@cf/meta/llama-3.3-70b-instruct-fp8-fast` | Recurring free Neurons allocation |
| Backup 4 | Cerebras Inference | `gpt-oss-120b` | Free access/limits depend on current developer plan |
| Backup 5 | SambaNova Cloud | `DeepSeek-V3.1` | Free access/limits depend on current developer plan |
| Backup 6 | Mistral API | `codestral-latest` | Account/plan dependent |
| Backup 7 | DeepSeek API | `deepseek-chat` | Paid or promotional access |
| Backup 8 | Together AI | `Qwen-Coder` | Trial or paid |
| Backup 9 | Cohere API | `command-a` | Trial or paid |

APK compilation is a separate build-executor concern. MungilEngine already has Android Gradle CI in GitHub Actions. Use the workflow-provided `GITHUB_TOKEN` with least privilege and the repository's configured GitHub Actions minutes. Do not treat a model API key as a build runner credential. For signed release APKs, keystore material must be separately stored as GitHub Actions secrets and must never be placed in model prompts or Vercel browser variables.

## Vercel environment names

All 50 secret variables follow this pattern and have been provisioned as empty sensitive variables on Production, Preview and Development:

- `MUNGIL_T2I_01_API_KEY` … `MUNGIL_T2I_10_API_KEY`
- `MUNGIL_I2V_01_API_KEY` … `MUNGIL_I2V_10_API_KEY`
- `MUNGIL_T2V_01_API_KEY` … `MUNGIL_T2V_10_API_KEY`
- `MUNGIL_WEB_01_API_KEY` … `MUNGIL_WEB_10_API_KEY`
- `MUNGIL_APK_01_API_KEY` … `MUNGIL_APK_10_API_KEY`

Additional variables:
- `MUNGIL_AI_ROTATION_ENABLED=false` — deliberate safety lock until reviewed adapters, shared health/quota state and tests are merged.
- `MUNGIL_AI_ROTATION_CATALOG` — JSON metadata describing each primary and backup, model, credential variable and access class.
- Existing provider credentials such as `GEMINI_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY`, `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` and `STABILITY_API_KEY` remain canonical for already implemented adapters. Do not duplicate their values into the new slot variables.

Never set an empty key to a fake value. Vercel secret slots are blank until real credentials are added. No keys were generated, scraped, borrowed, or embedded.

## Rotation rules required before enabling

1. Each task has an independent primary + nine backup order. A provider must explicitly support the task and pass a provider-specific request/response contract test.
2. Only non-empty, valid credentials and a supported model are eligible.
3. Rotate on provider 429, retryable 5xx, network failure, or timeout; honor `Retry-After` and provider reset windows.
4. Do not rotate on malformed requests, unsupported model/parameters, safety/content rejection, authorization failure caused by bad credentials, or other non-retryable 4xx. A 401/403 should mark that credential unhealthy and alert the operator, not blindly spray retries.
5. Persist health, circuit-breaker state, retry-after and budget state in shared storage (Upstash/Redis) because Vercel functions are ephemeral and process-local memory cannot coordinate replicas.
6. Add bounded exponential backoff with jitter, request idempotency, spend caps, per-user quotas, and per-provider concurrency limits. Long-running video jobs need asynchronous submit/poll/cancel and signed artifact handling.
7. Keep all secrets server-side. Never use `VITE_*` prefixes or return keys from health/status endpoints.
8. Enable rotation only after exact-head typecheck, unit/integration tests, security tests, and live provider smoke tests with owner-supplied keys. Smoke tests can consume credits.

## Official references

- Gemini pricing: https://ai.google.dev/gemini-api/docs/pricing
- Gemini key console: https://aistudio.google.com/apikey
- Groq keys / rate limits: https://console.groq.com/keys and https://console.groq.com/docs/rate-limits
- OpenRouter models / keys: https://openrouter.ai/models and https://openrouter.ai/keys
- Cloudflare Workers AI overview / pricing: https://developers.cloudflare.com/workers-ai/ and https://developers.cloudflare.com/workers-ai/platform/pricing/
- Pollinations API docs / account: https://gen.pollinations.ai/docs and https://enter.pollinations.ai/
- Brave Search API pricing: https://brave.com/search/api/
- Hugging Face Inference Providers pricing: https://huggingface.co/docs/inference-providers/main/pricing
- fal video API catalog: https://fal.ai/explore/text-to-video-apis and https://fal.ai/explore/image-to-video-apis
- Runway developer API: https://dev.runwayml.com/

## Open-source implementation references

- Google Gen AI JS/TS SDK: https://github.com/googleapis/js-genai
- Groq TypeScript SDK: https://github.com/groq/groq-typescript
- Vercel AI SDK: https://github.com/vercel/ai
- Cloudflare Workers AI examples: https://github.com/cloudflare/ai
- GitHub Actions: https://github.com/features/actions
- Android Gradle Plugin: https://developer.android.com/build

These repositories are implementation references, not free hosted inference credentials. Review licenses, pin versions, and avoid importing duplicate frameworks when a small provider-specific HTTP adapter is sufficient.
