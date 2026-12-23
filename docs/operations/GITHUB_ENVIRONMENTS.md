# GitHub Actions Environments

This setup mirrors the MungilEngine Vercel deployment scopes without copying or exposing secret values.

- Repository: `bowoheru37-crypto/MungilEngine`
- Vercel project: `mungil-engine`
- Vercel team slug: `saung4`
- Production branch: `main`
- Production URL: `https://mungil-engine.vercel.app`
- MCP endpoint: `https://mungil-engine.vercel.app/api/mcp`

## 1. Create the GitHub environments

After this change is merged into `main`:

1. Open **Actions → Bootstrap GitHub Environments**.
2. Select **Run workflow** on `main`.
3. Run it once. The workflow references and creates these environments if they do not exist:
   - `Production`
   - `Preview`
   - `Development`

The bootstrap does not read, print, generate, or change credentials.

## 2. Environment deployment-branch policy

In **Settings → Environments**, configure:

| Environment | Deployment branches |
| --- | --- |
| `Production` | Selected branches: `main` only |
| `Preview` | All branches |
| `Development` | All branches |

Keep Production restricted to `main`. Do not add required reviewers unless the repository's release process explicitly requires manual approval.

## 3. GitHub Actions secrets

Create these as **Environment secrets** in each environment, using the matching credential from its corresponding provider/Vercel scope. Never commit values to the repository.

| Secret name | Purpose |
| --- | --- |
| `MUNGIL_API_TOKEN` | Server-to-server gateway bearer token; required for protected API/MCP machine clients in production |
| `GEMINI_API_KEY` | Gemini text and multimodal provider |
| `GROQ_API_KEY` | Groq text provider |
| `OPENAI_API_KEY` | Server-only OpenAI text/coding provider credential; never expose to browser or mobile clients |
| `OPENAI_TEXT_MODEL` | Optional OpenAI model ID; defaults to `gpt-4.1-mini` and server-side overrides are allow-listed |
| `OPENROUTER_API_KEY` | OpenRouter provider |
| `OLLAMA_API_KEY` | Optional Bearer token for an authenticated Ollama HTTPS reverse proxy; never required for local Ollama itself |
| `META_MODEL_API_KEY` | Preferred Meta model credential |
| `CLOUDFLARE_API_TOKEN` | Cloudflare Workers AI |
| `STABILITY_API_KEY` | Stability AI image generation |
| `BRAVE_SEARCH_API_KEY` | Brave web-search integration |
| `BASE44_PERSONAL_ACCESS_TOKEN` | Base44 Qolbu Core integration |
| `GOOGLE_CLIENT_SECRET` | Google OAuth client secret |
| `MUNGIL_VIDEO_PROXY_SECRET` | Optional video-proxy HMAC secret |
| `MUNGIL_OAUTH_ENCRYPTION_KEY` | Required 32-byte server-only key whenever MCP Google OIDC durable storage is enabled; provision with both Redis REST variables. Leave unset while MCP Google OIDC is disabled. |
| `MUNGIL_PROVIDER_VAULT_KEYRING` | Provider-vault encryption keyring; configure only with the documented keyring format |
| `MUNGIL_REDIS_REST_TOKEN` | Optional shared Redis authentication |
| `CEREBRAS_API_KEY`, `MISTRAL_API_KEY`, `NVIDIA_API_KEY`, `COHERE_API_KEY`, `HF_TOKEN`, `GITHUB_MODELS_TOKEN` | Optional provider credentials for implemented adapters; add only when the matching provider is enabled |

Compatibility aliases, only if required by the corresponding integration:
- `META_API_KEY` and `MODEL_API_KEY` (legacy Meta credential aliases)
- `MUNGIL_WEB_01_API_KEY` (legacy Brave Search alias)

Do not create empty GitHub secrets. This repository's [blank environment template](../../.env.example) is a name/configuration checklist, not a secret payload. Leave optional or reserved provider integrations unset until their adapters and production acceptance checks are ready. `MUNGIL_API_TOKEN` is already configured as a sensitive value in the canonical Vercel project. For the Cloud Run backup, copy that exact value directly into Google Secret Manager as `mungil-api-token`; do not generate a different token for the backup because both hosts must honor the same server-to-server credential contract. Never print or commit the value.

## 4. GitHub Actions variables

Create these as **Environment variables** (not secrets), with environment-specific values where applicable:

| Variable | Production value / guidance |
| --- | --- |
| `APP_URL` | `https://mungil-engine.vercel.app` |
| `BASE44_API_BASE_URL` | Leave unset until the authoritative Base44 API endpoint is verified. |
| `BASE44_APP_ID` | Existing Base44 app ID; confirm from the authoritative Base44 project |
| `GOOGLE_CLIENT_ID` | Leave unset until MCP Google OIDC is intentionally enabled together with `GOOGLE_CLIENT_SECRET`, `MUNGIL_REDIS_REST_URL`, `MUNGIL_REDIS_REST_TOKEN`, and `MUNGIL_OAUTH_ENCRYPTION_KEY`. Firebase Google Sign-In uses the Firebase client configuration and does not require this server-side MCP OIDC pair. |
| `OAUTH_ISSUER` | Canonical OAuth issuer URL if OAuth authorization server is enabled |
| `MCP_ALLOWED_ORIGINS` | Exact trusted browser origins only; no wildcard |
| `BACKEND_ALLOWED_ORIGINS` | Exact trusted browser origins only; no wildcard |
| `GEMINI_TEXT_MODEL` | Use the reviewed model ID currently selected by the app |
| `GROQ_TEXT_MODEL` | Use the reviewed model ID currently selected by the app |
| `OPENROUTER_FREE_MODEL` | Use the reviewed free model ID or leave unset for app default |
| `CLOUDFLARE_TEXT_MODEL` | `@cf/meta/llama-3.3-70b-instruct-fp8-fast` |
| `MUNGIL_UPSTREAM_AI_HOURLY_CAP` | `120` unless an approved capacity policy says otherwise |
| `MUNGIL_TRUST_PROXY_HOPS` | Leave unset unless the proxy topology has been verified |
| `MUNGIL_AI_ROTATION_ENABLED` | Keep disabled (`false`) until all task-specific adapters, health checks, shared quota state and CI tests are complete |
| `MUNGIL_AI_ROTATION_CATALOG` | Only the reviewed versioned catalog; metadata alone does not enable routing |
| `MUNGIL_REDIS_REST_URL` | HTTPS Upstash-compatible REST endpoint; set only with its matching token. Required for production shared quotas and durable OAuth/Provider Vault storage. |

Do not set only one of `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`: the server deliberately rejects partial MCP Google OIDC configuration during initialization. Enable the pair only after Redis REST URL/token and a valid 32-byte `MUNGIL_OAUTH_ENCRYPTION_KEY` are ready together. This MCP OIDC server configuration is separate from Firebase's browser Google Sign-In provider.

For Preview and Development, use their own canonical application URLs and exact origin allowlists. Do not copy the Production origin into those scopes.

`CLOUDFLARE_ACCOUNT_ID` is an account identifier, not an API key. Store it as an Environment variable if the Cloudflare adapter requires it. `BASE44_API_BASE_URL`, `BASE44_APP_ID`, and `GOOGLE_CLIENT_ID` are also non-secret configuration values. Do not infer the Base44 endpoint or app ID from a project display name; confirm both in the connected Base44 project before setting them.

### Cloud Run deployment variables

The separate `cloud-run-backup` GitHub Environment also requires these **Variables** (not secrets) before its deployment job can run:

| Variable | Required | Guidance |
| --- | --- | --- |
| `GCP_PROJECT_ID` | Yes | Google Cloud project ID |
| `GCP_REGION` | Yes | Deployment region, for example `asia-southeast1` |
| `GCP_WIF_PROVIDER` | Yes | Full Workload Identity Federation provider resource name |
| `GCP_DEPLOY_SERVICE_ACCOUNT` | Yes | GitHub Actions deployment service-account email |
| `GCP_RUNTIME_SERVICE_ACCOUNT` | Yes | Cloud Run runtime service-account email |
| `GCP_CLOUD_RUN_SERVICE` | No | Defaults to `mungil-engine-backup` |
| `GCP_ARTIFACT_REGISTRY_REPOSITORY` | No | Defaults to `mungil-engine`; repository must already exist |

Cloud Run runtime secrets are managed separately in Google Secret Manager, not as empty GitHub secrets. The exact mapping and one-time infrastructure setup are documented in [Cloud Run disaster recovery](../CLOUD_RUN_DISASTER_RECOVERY.md).

## Canonical Vercel runtime configuration

The canonical Vercel project is `mungil-engine` (team `saung4`), Node.js `24.x`, production branch `main`, region `sin1`, with canonical origin `https://mungil-engine.vercel.app`.

The following non-secret values have been populated across Production, Preview and Development from repository configuration:

| Variable | Configured value |
| --- | --- |
| `APP_URL` | `https://mungil-engine.vercel.app` |
| `PUBLIC_APP_ORIGIN` | `https://mungil-engine.vercel.app` |
| `BACKEND_ALLOWED_ORIGINS` | `https://mungil-engine.vercel.app` |
| `MCP_ALLOWED_ORIGINS` | `https://mungil-engine.vercel.app` |
| `GOOGLE_CLIENT_ID` | Leave unset together with `GOOGLE_CLIENT_SECRET` until server-side MCP Google OIDC is enabled with Redis and `MUNGIL_OAUTH_ENCRYPTION_KEY`. Firebase browser Google Sign-In reads `firebase-applet-config.json`. |
| `FIREBASE_PROJECT_ID` | `ace-catcher-n9brs` |
| `FIREBASE_FIRESTORE_DATABASE_ID` | `ai-studio-mungilenginev7bo-ce23576e-b682-4716-a40f-ccb3c29e8bc7` |
| `GEMINI_TEXT_MODEL` | `gemini-3.8-flash` |
| `OLLAMA_BASE_URL` | Leave unset unless a reachable Ollama server is intentionally configured; hosted Vercel requires public HTTPS, not localhost/private LAN |
| `OLLAMA_TEXT_MODEL` | `qwen2.5:7b` (must be installed on the Ollama host and permitted by free-only model policy) |
| `IMAGE_GENERATION_PROVIDER` | `auto` unless an implemented image adapter is explicitly selected |
| `COMFYUI_BASE_URL`, `COMFYUI_WORKFLOW_JSON`, `COMFYUI_NODE_MAP_JSON` | Self-hosted ComfyUI only; do not treat these as Comfy Cloud API settings |
| `GROQ_TEXT_MODEL` | `openai/gpt-oss-120b` |
| `OPENROUTER_FREE_MODEL` | `openrouter/free` |
| `CLOUDFLARE_TEXT_MODEL` | `@cf/meta/llama-3.3-70b-instruct-fp8-fast` |
| `MUNGIL_T2I_02_MODEL` | `black-forest-labs/flux.1-schnell` |
| `MUNGIL_UPSTREAM_AI_HOURLY_CAP` | `120` |
| `MUNGIL_AI_FREE_ONLY` | `true` |
| `MUNGIL_AI_ROTATION_ENABLED` | `false` |

Encryption keys must remain strictly separate and server-only:
- `MUNGIL_OAUTH_ENCRYPTION_KEY`: 32 random bytes encoded as 64 hex characters or 32-byte base64url (durable MCP OAuth).
- `MUNGIL_PROVIDER_VAULT_KEYRING`: JSON `{"activeKeyId":"k1","keys":{"k1":"<32-byte-base64>"}}` (Personal Provider Vault).

Do not introduce legacy/conflicting variable names (`UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `REDIS_URL`, `FIREBASE_API_KEY`, `GOOGLE_API_KEY`). Use canonical `MUNGIL_REDIS_REST_URL` + `MUNGIL_REDIS_REST_TOKEN` (read/write HTTPS REST credentials), `FIREBASE_WEB_API_KEY` (server-side Identity Toolkit account-status lookup, distinct from `GEMINI_API_KEY`), `GEMINI_API_KEY`, and `META_MODEL_API_KEY`.

A 384-bit server-to-server `MUNGIL_API_TOKEN` has been generated and stored as a sensitive Vercel environment value. Its value is intentionally not written to Git or documentation. Before enabling the Cloud Run backup, store the matching value in Google Secret Manager as `mungil-api-token`.

The following credentials remain intentionally blank for the owner to supply in Google AI Studio / Vercel (`mungil-engine`) / GitHub Environments: `FIREBASE_WEB_API_KEY`, `GOOGLE_CLIENT_SECRET` (only when enabling MCP Google OIDC), `MUNGIL_REDIS_REST_URL` / `MUNGIL_REDIS_REST_TOKEN`, `MUNGIL_OAUTH_ENCRYPTION_KEY`, `MUNGIL_PROVIDER_VAULT_KEYRING`, and provider API keys (`GEMINI_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY`, `META_MODEL_API_KEY`, `CLOUDFLARE_API_TOKEN` + `CLOUDFLARE_ACCOUNT_ID`, `STABILITY_API_KEY`, `BRAVE_SEARCH_API_KEY`). Do not fill reserved provider slots unless their task adapter is implemented and tested.

`MUNGIL_TRUST_PROXY_HOPS` is intentionally unset: the server detects Vercel's proxy topology automatically. Do not invent Redis URL/token or encryption-key values.

## 5. Reserved provider slots

The Vercel project currently contains reserved `MUNGIL_T2I_*`, `MUNGIL_I2V_*`, `MUNGIL_T2V_*`, `MUNGIL_WEB_*`, and `MUNGIL_APK_*` credential slots. Their Vercel metadata explicitly says they are not runtime-enabled until reviewed adapters are implemented. Do not populate or duplicate these as GitHub secrets yet. Add them only with the corresponding adapter, tests, and documented provider contract.

Likewise, NVIDIA and Cohere credentials are reserved in the current main-branch registry and should remain unset until their adapters are implemented and reviewed.

## 6. Security and synchronization rules

- GitHub Environment secrets and Vercel Environment Variables are separate stores; neither platform synchronizes them automatically.
- Use the same secret value across platforms only when the application contract requires the same credential. Otherwise issue separate credentials.
- Keep all API keys, bearer tokens, OAuth client secrets, Redis tokens, and HMAC keys in Environment secrets.
- Never use a `VITE_` prefix for server credentials.
- Never paste secrets into issues, pull requests, workflow logs, commit messages, or this document.
- Do not make CI depend on optional third-party credentials. Unit tests, type checks, builds, and security scans must remain runnable without paid-provider keys.
- The bootstrap workflow is intentionally credential-free. It only provisions the three environment references; it does not deploy the application.

## 7. Google AI Studio & Gemini Coexistence (Zero Conflict with Vercel)

Google AI Studio previews (`ais-dev-*` / `ais-pre-*`) and Vercel production (`https://mungil-engine.vercel.app`) share the same codebase and Firebase project without overwriting each other's settings:

| Setting / Service | Google AI Studio (Dev / Shared Preview) | Vercel (`mungil-engine` Production) | Conflict Rule |
| --- | --- | --- | --- |
| `APP_URL` | Automatically injected by AI Studio (`https://ais-dev-*.run.app` or `https://ais-pre-*.run.app`) | `https://mungil-engine.vercel.app` | Keep environment-specific; do not copy `ais-dev-*` / `ais-pre-*` into Vercel `PUBLIC_APP_ORIGIN`, `BACKEND_ALLOWED_ORIGINS`, or `MCP_ALLOWED_ORIGINS` (`AISTUDIO_PREVIEW_IN_VERCEL_PROD`). |
| `BACKEND_ALLOWED_ORIGINS` / `MCP_ALLOWED_ORIGINS` | Combines `APP_URL` + configured exact origins automatically | `https://mungil-engine.vercel.app` | Exact HTTPS origins only; never wildcard `*`. |
| `GEMINI_API_KEY` | Managed in **AI Studio > Settings > Secrets** (server-side only) | Managed in **Vercel > Settings > Environment Variables** (server-side only) | Never expose via `VITE_*`; never use legacy `GOOGLE_API_KEY`; never reuse `FIREBASE_WEB_API_KEY`. |
| `GEMINI_TEXT_MODEL` | Optional; defaults to `gemini-4-hydrogen` (honored by `/api/ai/providers`, `/v1/generations`, `/api/ai/guide`, and prompt router) | `gemini-3.8-flash` | Approved values: `gemini-4-hydrogen`, `gemini-3.8-flash`, `gemini-3.5-flash-lite`, `gemini-4-neon`, `gemini-helium`. Deprecated IDs (`gemini-1.5-*`, `gemini-2.0-*`, `gemini-pro`, `lyria-realtime-exp`) are rejected. |
| Firebase project & Firestore DB | Managed via `firebase-applet-config.json` (`ace-catcher-n9brs`, DB `ai-studio-mungilenginev7bo-ce23576e-b682-4716-a40f-ccb3c29e8bc7`) | `FIREBASE_PROJECT_ID=ace-catcher-n9brs`, `FIREBASE_FIRESTORE_DATABASE_ID=ai-studio-mungilenginev7bo-ce23576e-b682-4716-a40f-ccb3c29e8bc7` | Both runtimes share the same Starter Tier project and Firestore rules. Do not edit `firebase-applet-config.json`. |
| `FIREBASE_WEB_API_KEY` | Optional on local dev; required for server-side Identity Toolkit account-status checks | Required in Production for `/api/user/provider-vault/*` account lookup | Distinct from `GEMINI_API_KEY`. Never use legacy `FIREBASE_API_KEY`. |
| Google Sign-In vs MCP Google OIDC | Browser Sign-In uses `firebase-applet-config.json`'s `oAuthClientId` | Server-side MCP OIDC uses a **separate** `GOOGLE_CLIENT_ID` + `GOOGLE_CLIENT_SECRET` pair (with Redis + `MUNGIL_OAUTH_ENCRYPTION_KEY`) | Never copy the Firebase browser `oAuthClientId` into server `GOOGLE_CLIENT_ID` (`GOOGLE_OAUTH_BROWSER_CLIENT_MISUSED`). |
| Firebase Auth Authorized Domains | Add active `ais-dev-*` / `ais-pre-*` preview hosts when testing Google Sign-In | Ensure `mungil-engine.vercel.app` and `ace-catcher-n9brs.firebaseapp.com` remain listed | Both domains stay active simultaneously in Firebase Console > Authentication > Settings > Authorized domains. |
| Shared Redis & Encryption Keys | Optional in local AI Studio dev (in-memory fallback only when `NODE_ENV !== 'production'`) | Mandatory for production shared quotas, durable OAuth, and Provider Vault (`MUNGIL_REDIS_REST_URL`, `MUNGIL_REDIS_REST_TOKEN`, `MUNGIL_OAUTH_ENCRYPTION_KEY`, `MUNGIL_PROVIDER_VAULT_KEYRING`) | Keep `MUNGIL_OAUTH_ENCRYPTION_KEY` and `MUNGIL_PROVIDER_VAULT_KEYRING` strictly distinct. |

Runtime status check: `GET /api/ai/providers` returns a secret-free `aiStudio.runtime` summary (`environment`, `firebaseProjectCanonical`, `firebaseAccountLookupConfigured`, `googleOidcConfigured`, `sharedRedisConfigured`, `providerVaultConfigured`, `allowedOriginCount`, `coexistsWithCanonicalVercel`).

## 8. Complete Status & Manual Checklist (Google, Gemini, Firebase, AI Studio, Vercel)

Snapshot observed directly in the Google AI Studio workspace on **2026-12-19** via `GET http://127.0.0.1:3000/api/health/ready`, `firebase-applet-config.json`, `scripts/verify-env-contract.mjs`, and live HTTP probes against `https://mungil-engine.vercel.app`. No secret values are recorded here.

### 8.1 Completed and Verified Automatically (No Cost / Included in Repo or Starter Tier)

| Component | Status | Evidence |
| --- | --- | --- |
| Offline Tier-0 engine & procedural generator (`local-fast-raster`) | **Active** | Built into runtime; reported in `aiProviders.configuredIds`. |
| Server-to-server gateway token in AI Studio preview (`MUNGIL_API_TOKEN`) | **Configured in AI Studio runtime** | `/api/health/ready` reports `apiAuth: { ok: true, mode: "bearer-configured", tokenConfigured: true }`. |
| `groq`, `openrouter`, `meta-model-api` in AI Studio preview | **Configured in AI Studio runtime** | `/api/health/ready` reports `configuredCount: 4`, `configuredIds: ["groq", "openrouter", "local-fast-raster", "meta-model-api"]`. Live upstream quotas remain unprobed. |
| Firebase Starter Tier client config (`firebase-applet-config.json`) | **Installed** | Project `ace-catcher-n9brs`, Auth domain `ace-catcher-n9brs.firebaseapp.com`, Firestore DB `ai-studio-mungilenginev7bo-ce23576e-b682-4716-a40f-ccb3c29e8bc7`, Storage bucket `ace-catcher-n9brs.firebasestorage.app`, browser `oAuthClientId` present. |
| Firestore security rules (`firestore.rules`) & blueprint (`firebase-blueprint.json`) | **Present** | Default deny; owner-scoped `cloudSaves` and legacy `userProviderKeys` (`allow list: if false`). Legacy rules cutover remains **HOLD** pending migration proof. |
| Google/Gemini server config unification & anti-conflict checks | **Implemented & Tested** | `resolveGeminiTextModel`, `detectRuntimePlatform`, and `auditRuntimeEnvironmentContract` (`serverSafety.ts`, `server.ts`, `aiPromptRouter.ts`). |
| Auth, tenant isolation, OAuth durable store, cross-instance Redis & edge tests | **Tested locally** | Passed unit & integration suites (`firebaseIdToken`, `providerVaultCrypto`, `providerVaultStore`, `upstashQuotaStore`, `mcpOAuthDurableStore`, `mcpOAuthServer`, `serverSafety`, `deploymentOrigins`, `serverHttp.integration`). |
| Env template contract & zero-Zod policy | **Verified** | `node scripts/verify-env-contract.mjs --env-file .env.example` (`ok: true`), `npm run verify:no-zod` (`PASS`), `npm run lint` (`tsc --noEmit`), `npm run build` (`vite build`). |

### 8.2 Not Yet Configured in AI Studio Runtime (Free / Starter-Tier Services)

Because the AI Studio agent sandbox cannot edit **Settings > Secrets** or external consoles, these keys are **not yet present** in the running preview server (or require owner verification):

| Service / Variable | Status in AI Studio Preview | Free-Tier Note | Where Owner Adds It |
| --- | --- | --- | --- |
| `GEMINI_API_KEY` | **MISSING** (`google-gemini` absent from `configuredIds`) | Free quota available subject to Google AI Studio account, model, and region. | **AI Studio > Settings > Secrets** & **Vercel > Settings > Env Vars** (get key at `https://aistudio.google.com/apikey`). |
| `FIREBASE_PROJECT_ID` / `FIREBASE_FIRESTORE_DATABASE_ID` | **Unset in server env** (present only in client `firebase-applet-config.json`) | Free public identifiers (`ace-catcher-n9brs` / `ai-studio-mungilenginev7bo-ce23576e-b682-4716-a40f-ccb3c29e8bc7`). | **AI Studio > Settings > Env/Secrets** & **Vercel > Settings > Env Vars**. |
| `FIREBASE_WEB_API_KEY` | **MISSING** in server env | Required for server-side Identity Toolkit account-status verification on `/api/user/provider-vault/*`. **Must not reuse `GEMINI_API_KEY`.** | Firebase Console > Project Settings > General > Web API key -> add to server env (restrict API scope in GCP Console). |
| `MUNGIL_REDIS_REST_URL` + `MUNGIL_REDIS_REST_TOKEN` | **MISSING** (`quotaStore.mode: "process-local"`, `ok: false`) | Upstash Redis offers a free HTTPS REST tier. Required for shared quotas, Firebase revocation watermarks, durable OAuth, and Provider Vault. | Create database at `https://console.upstash.com/` -> add both vars to AI Studio & Vercel. |
| `MUNGIL_OAUTH_ENCRYPTION_KEY` | **MISSING** (`oauthStore.mode: "fail-closed"`, `ok: false`) | Free local secret (`openssl rand -hex 32`). Required only when enabling durable MCP OAuth / Google OIDC with Redis. | Generate locally; never commit or paste in chat. |
| `MUNGIL_PROVIDER_VAULT_KEYRING` | **MISSING** | Free local JSON keyring (`{"activeKeyId":"k1","keys":{"k1":"<32-byte-base64>"}}`), strictly distinct from `MUNGIL_OAUTH_ENCRYPTION_KEY`. | Generate locally; add with Redis to enable server-side encrypted Provider Vault. |
| `GOOGLE_CLIENT_ID` + `GOOGLE_CLIENT_SECRET` | **MISSING (optional)** | Free to create in Google Cloud Console, **only** needed for server-side MCP Google OIDC (do not copy Firebase browser `oAuthClientId`). | Leave unset unless enabling MCP Google OIDC with Redis + `MUNGIL_OAUTH_ENCRYPTION_KEY`. |
| `CLOUDFLARE_API_TOKEN` + `CLOUDFLARE_ACCOUNT_ID` | **MISSING** | Recurring free daily Neurons quota for text & image (`@cf/meta/llama-3.3-70b-instruct-fp8-fast`, Flux). | `https://dash.cloudflare.com/` -> Workers AI. |
| Optional free-tier providers (`CEREBRAS_API_KEY`, `MISTRAL_API_KEY`, `HF_TOKEN`, `GITHUB_MODELS_TOKEN`, `BRAVE_SEARCH_API_KEY`) | **MISSING** | Account- and region-dependent free quotas; router entries exist. | Respective provider consoles -> add only the ones you intend to use. |
| Firebase App Check (`recaptchaSiteKey`) & Analytics (`measurementId`) | **Unset** in `firebase-applet-config.json` | Optional hardening / analytics (free tier available). | Firebase Console > App Check / Analytics (optional). |

### 8.3 Intentionally Disabled / Paid-Only Services (No Billing Required Now)

- **Gemini paid-only models** (kept gated until you attach a billing-enabled key): `gemini-4-carbon`, `gemini-4-neon`, `gemini-4-argon`, `gemini-3-pro-image`, `gemini-nano-banana-3`, `gemini-3.1-flash-lite-image`, `gemini-omni-1.2-flash`, `genie-4`, `lyria-4`, `lyria-3.5`, `lyria-3-clip-preview`.
- **Automatic multi-provider rotation** (`MUNGIL_AI_ROTATION_ENABLED=false`): intentionally disabled until every task adapter and shared Redis quota gate passes live verification.
- **Legacy plaintext Firestore `userProviderKeys` cutover**: intentionally **HOLD** until encrypted Provider Vault migration, read-back verification, and legacy document cleanup are proven on a non-production project.

### 8.4 Manual Actions Required Outside Google AI Studio (Cannot Be Automated Here)

1. **Google AI Studio (`Settings > Secrets`)**: add `GEMINI_API_KEY`, `FIREBASE_PROJECT_ID`, `FIREBASE_FIRESTORE_DATABASE_ID`, `FIREBASE_WEB_API_KEY`, and any desired free-tier keys (`CLOUDFLARE_*`, etc.). Verify `GET /api/health/ready` adds `google-gemini` to `aiProviders.configuredIds`.
2. **Firebase Console (`ace-catcher-n9brs`)**:
   - Confirm **Authentication → Sign-in method → Google** is enabled.
   - Add all active hosts under **Authentication → Settings → Authorized domains**: `ace-catcher-n9brs.firebaseapp.com`, `mungil-engine.vercel.app`, and your active AI Studio preview hosts (`ais-dev-*.run.app`, `ais-pre-*.run.app`).
   - Restrict `FIREBASE_WEB_API_KEY` in Google Cloud Console to Firebase Authentication / Identity Toolkit APIs.
   - Review/deploy `firestore.rules` only after Provider Vault migration gates are met (do **not** remove legacy `userProviderKeys` rules prematurely).
3. **Upstash Console (`https://console.upstash.com/`)**: create a free Redis database (REST enabled) and place `MUNGIL_REDIS_REST_URL` + `MUNGIL_REDIS_REST_TOKEN` (never `UPSTASH_REDIS_REST_*` or `REDIS_URL`) in Vercel and AI Studio.
4. **Vercel Dashboard (`https://vercel.com/saung4/mungil-engine`)** — *no Vercel CLI or token exists in this sandbox*:
   - Confirm all non-secret defaults from Section 4 and add required server secrets (`GEMINI_API_KEY`, `FIREBASE_WEB_API_KEY`, `MUNGIL_API_TOKEN`, `MUNGIL_REDIS_REST_URL`, `MUNGIL_REDIS_REST_TOKEN`, `MUNGIL_OAUTH_ENCRYPTION_KEY`, `MUNGIL_PROVIDER_VAULT_KEYRING`).
   - **Edge challenge blocker observed on 2026-12-19**: live probes to `/`, `/api/health`, `/api/health/ready`, `/api/provider-vault/identity`, and `/api/ai/providers` on `https://mungil-engine.vercel.app` all returned `HTTP/2 429` with `x-vercel-mitigated: challenge`. Configure a **scoped** Vercel Firewall/WAF rule or Automation Protection Bypass secret header for `/api/health` and `/api/health/ready` (and authorized API/MCP clients if needed) without disabling bot protection globally.
   - Redeploy **Production** and verify live `GET https://mungil-engine.vercel.app/api/health/ready` returns `200` with `quotaStore.mode: "upstash-redis"` and `apiAuth.ok: true`.
5. **Local / CI Strict Env Audit**: run `node scripts/verify-env-contract.mjs --env-file <your-local-env-file> --strict-production` locally (never commit the populated file) and confirm `ok: true` with zero `errors` and zero `strictMissing`.
6. **GitHub Environments & Live Production Proofs**: configure `Production`, `Preview`, `Development`, and `cloud-run-backup` secrets/variables in GitHub, run exact-head CI, and perform live browser Google Sign-In, live Firebase revocation, multi-instance Redis quota testing, and non-production Provider Vault migration read-back before moving the release disposition off **HOLD**.


