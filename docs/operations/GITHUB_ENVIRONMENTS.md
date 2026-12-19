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
| `OPENAI_API_KEY` | OpenAI provider credential slot; enable only where its adapter is configured |
| `OPENROUTER_API_KEY` | OpenRouter provider |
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
| `CEREBRAS_API_KEY`, `MISTRAL_API_KEY`, `HF_TOKEN`, `GITHUB_MODELS_TOKEN` | Optional provider credentials; add only for an implemented and enabled adapter |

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
