# Mungil AI Development Center

Mungil AI Development Center is the single server-side orchestration surface for game-development AI. It extends the existing provider registry and structured prompt router; it does not create a parallel provider system.

## Provider coverage

| Provider | Environment | Integrated tasks | Free access classification |
|---|---|---|---|
| Google Gemini | `GEMINI_API_KEY` | Structured text / game planning | Recurring free tier; per-model and per-project limits |
| Groq | `GROQ_API_KEY` | Structured text / coding prompts | Recurring free tier; model/account limits |
| OpenRouter | `OPENROUTER_API_KEY` | Structured text / model routing | Free-model routing; availability and limits vary |
| Cloudflare Workers AI | `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` | Structured text and existing image adapter | Daily free Neurons allowance; paid overage may apply |
| NVIDIA NIM | `NVIDIA_API_KEY` | Structured text / coding prompts | Model-specific free prototype endpoints; availability can change |
| Cohere | `COHERE_API_KEY` | Structured text / coding prompts | Account/model-dependent trial or free allowance |
| LM Studio | `LM_STUDIO_BASE_URL` or `LM_STUDIO_WS_URL` | Local text, coding and vision adapters | Local inference; hardware and electricity costs still apply |
| Meta Muse | `META_MODEL_API_KEY` | Existing structured text adapter | Not assumed free; excluded by default free-only routing |
| Stability AI / ComfyUI / Stable Diffusion | Existing image provider settings | Existing image generation | Local providers remain available; hosted Stability usage is not assumed free |
| Gemini media APIs | Existing server-side media integration | Existing music/video paths | Must be checked against the selected account's current quota and billing tier |

Provider capabilities in the registry are separated from implemented task adapters. A listed capability is not proof that a task adapter exists.

## Prompt generator production acceptance

Provider availability and model catalog entries are not proof of a working generator. Every modality must be mapped to a tested adapter, actual artifact retrieval/verification and target-specific acceptance as defined in [the Production-Grade Prompt Generator Standard](PROMPT_GENERATOR_MATURITY_STANDARD.md). Preserve the free-only and offline policies below; never silently route to paid inference or claim an unsupported modality.

## Free-only policy

`MUNGIL_AI_FREE_ONLY` defaults to `true`. In this mode the structured text router:
- Allows only the reviewed free-model IDs for Gemini, Groq, Cloudflare, OpenRouter, NVIDIA and Cohere.
- Allows local LM Studio.
- Excludes Meta Muse because its current account entitlement is not established as a recurring free tier.
- Does not accept arbitrary model IDs through server-side provider overrides.
- Continues to use bounded response reads, per-attempt abort timeouts, schema validation and provider failover.

Set `MUNGIL_AI_FREE_ONLY=false` only after an explicit decision to allow paid models and after provider billing limits are configured. This switch does not change provider-side billing settings.

**Important:** free allowances are not unlimited and can change. Cloudflare's free Neurons allowance can lead to paid overage on billable accounts. Gemini free-tier data handling differs from paid services. NVIDIA free hosted endpoints may be limited to prototyping, evaluation or research. Cohere free/trial availability depends on account and model. Keep provider billing disabled or configure provider-side spend caps and alerts where available. The application cannot infer whether an account has linked billing or guarantee that an upstream provider will never charge.

## Credentials

All credentials are server-side environment variables or secret-manager entries. Never use `VITE_*` prefixes, commit values, include values in browser requests, or print them in logs. The public provider registry returns configuration booleans and metadata only, never credential values.

For local development, copy the variable names from `.env.example` into an untracked `.env` file. For production, use the hosting platform's encrypted environment-variable or secret-manager facility. The Cloud Run backup workflow optionally mounts `nvidia-api-key` and `cohere-api-key` when those Secret Manager secrets exist.

## Request routing and resilience

The existing structured prompt router sorts eligible providers by priority, bounds total execution time, caps response bodies at 256 KiB, aborts timed-out requests, validates the generated JSON before returning it, and falls through on HTTP failures, rate limits, malformed responses and timeouts. Provider rate limits remain authoritative upstream; the local application budget is not a provider quota or a distributed spend ceiling.

The game runtime and generated game builds must not depend on a live AI provider. AI is an authoring-time capability; compilation, deterministic simulation and gameplay must remain usable offline.

## Validation

Run:

```sh
npm test
npm run lint
npm run build
```

The dedicated `src/engine/aiDevelopmentCenter.test.ts` suite uses mocked fetch responses to verify NVIDIA NIM and Cohere request shapes, response parsing, secret non-disclosure, free-tier model defaults and failover. These tests do not use live credentials and do not prove live account entitlement or production provider availability.

## Official references

- [Gemini API pricing and limits](https://ai.google.dev/gemini-api/docs/pricing)
- [Groq rate limits](https://console.groq.com/docs/rate-limits)
- [OpenRouter free models](https://openrouter.ai/models?max_price=0)
- [Cloudflare Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/)
- [NVIDIA NIM free endpoint example](https://build.nvidia.com/openai/gpt-oss-20b)
- [NVIDIA NIM API reference](https://docs.nvidia.com/nim/large-language-models/reference/api-reference)
- [Cohere v2 Chat API](https://docs.cohere.com/v2/reference/chat)
