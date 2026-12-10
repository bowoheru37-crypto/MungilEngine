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
| `MUNGIL_API_TOKEN` | Server-to-server gateway bearer token; required for protected API/MCP calls |
| `GEMINI_API_KEY` | Google Gemini provider |
| `GROQ_API_KEY` | Groq provider |
| `OPENAI_API_KEY` | OpenAI provider |
| `OPENROUTER_API_KEY` | OpenRouter provider |
| `META_MODEL_API_KEY` | Preferred Meta model credential |
| `CLOUDFLARE_API_TOKEN` | Cloudflare Workers AI |
| `STABILITY_API_KEY` | Stability AI image generation |
| `BASE44_PERSONAL_ACCESS_TOKEN` | Base44 Qolbu Core integration |
| `GOOGLE_CLIENT_SECRET` | Google OAuth client secret |
| `MUNGIL_VIDEO_PROXY_SECRET` | Optional video-proxy HMAC secret |
| `MUNGIL_REDIS_REST_TOKEN` | Optional shared Redis authentication |
| `LM_STUDIO_API_TOKEN` | Optional self-hosted LM Studio authentication |

Compatibility aliases, only if the corresponding application integration still uses them:
- `META_API_KEY` (legacy alias for `META_MODEL_API_KEY`)

Do not create empty secrets. Leave optional integrations unset until their real credentials and runtime adapters are ready. Do not generate a new `MUNGIL_API_TOKEN` just for GitHub: use the same securely-held value as the Vercel gateway when the value is available to the operator.

## 4. GitHub Actions variables

Create these as **Environment variables** (not secrets), with environment-specific values where applicable:

| Variable | Production value / guidance |
| --- | --- |
| `APP_URL` | `https://mungil-engine.vercel.app` |
| `BASE44_API_BASE_URL` | `https://qolbu-core-build.base44.app/api` |
| `BASE44_APP_ID` | Existing Base44 app ID; confirm from the authoritative Base44 project |
| `GOOGLE_CLIENT_ID` | Google OAuth client ID (not a secret) |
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
| `MUNGIL_REDIS_REST_URL` | Optional Redis REST endpoint; set only with the matching token |

For Preview and Development, use their own canonical application URLs and exact origin allowlists. Do not copy the Production origin into those scopes.

`CLOUDFLARE_ACCOUNT_ID` is an account identifier, not an API key. Store it as an Environment variable if the Cloudflare adapter requires it. `BASE44_API_BASE_URL`, `BASE44_APP_ID`, and `GOOGLE_CLIENT_ID` are also non-secret configuration values.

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
