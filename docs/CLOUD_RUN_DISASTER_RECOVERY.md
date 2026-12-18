# Cloud Run disaster-recovery deployment

## Purpose and architecture

MungilEngine remains a single application with one canonical GitHub source of truth:

- Repository: `bowoheru37-crypto/MungilEngine`
- Production source branch: `main`
- Primary host: Vercel
- Independent backup host: Google Cloud Run
- Build/runtime contract: the same Express `server.ts`, React/Vite frontend, API routes and repository dependencies

Google AI Studio is an authoring and deployment interface, not the runtime failover mechanism itself. Its Build mode can publish an application to Cloud Run, but the durable production path for this repository is GitHub Actions plus Cloud Run. This avoids maintaining a second, divergent copy of MungilEngine in an AI Studio-only workspace.

The backup is deployed to its own `run.app` URL. The workflow does not alter Vercel, DNS, production database settings or custom-domain routing.

## What is implemented in this repository

- A production Docker image based on Node.js 24, matching `package.json`'s `engines.node: 24.x` and the canonical Vercel runtime. The container starts the same `node server.ts` entrypoint used by the package `start` script and the Cloud Run validator.
- A Docker build context that excludes Android/native projects, local credentials and unrelated repository content.
- A pull-request container build and runtime smoke test for `/api/health` and the SPA shell.
- A GitHub Actions deployment workflow using Google Workload Identity Federation (no service-account JSON key stored in GitHub).
- Immutable Artifact Registry image tags based on the exact Git commit SHA.
- Cloud Run deployment with bounded CPU, memory, concurrency and instance count.
- Runtime credentials loaded from Google Secret Manager, never committed to Git.
- Post-deployment health and frontend HTTP checks.
- Exact-origin configuration for the deployed `run.app` hostname.

The deployment job is intentionally skipped until the required Google Cloud GitHub variables are present. It then validates the required `mungil-api-token` secret and the pre-created Artifact Registry repository before deploying. A green container build/smoke test is not a claim that Cloud Run has been provisioned or that a live backup is healthy.

## One-time Google Cloud setup

Use a user-managed Google Cloud project. Enable these APIs:

- Cloud Run API: `run.googleapis.com`
- Artifact Registry API: `artifactregistry.googleapis.com`
- IAM Credentials API: `iamcredentials.googleapis.com`
- Security Token Service API: `sts.googleapis.com`
- Secret Manager API: `secretmanager.googleapis.com`

Create the Artifact Registry Docker repository once in the selected region (for example, repository ID `mungil-engine`) before enabling deployment. The workflow only verifies that the repository exists; it does not create it. Grant the deployment identity repository-level Artifact Registry Writer permission.

Create two service accounts:

1. **Deployment identity** used by GitHub Actions through Workload Identity Federation.
2. **Runtime identity** attached to the Cloud Run service.

Grant the deployment identity only the required permissions:

- Artifact Registry Writer on the pre-created target repository.
- Cloud Run Admin for the target project/service.
- Service Usage Consumer on the project.
- Service Account User on the dedicated runtime service account.

Configure Workload Identity Federation with a GitHub OIDC provider. Map the repository and ref claims, restrict the provider attribute condition to this repository and the `refs/heads/main` branch, and grant `roles/iam.workloadIdentityUser` on the deployment service account to the matching GitHub `principalSet`. The deployment job uses the GitHub Environment `cloud-run-backup`; if your provider binds the OIDC subject to the environment, use the corresponding environment subject and still restrict `assertion.ref` to `refs/heads/main`. Do not create or download a long-lived service-account key.

Grant the runtime identity Secret Manager Secret Accessor only on the secrets it needs. It must be able to access `mungil-api-token` and any optional provider secrets enabled below. Do not grant project-wide secret access if per-secret IAM bindings are practical.

Create the required secret:

- Secret name: `mungil-api-token`
- Secret value: a cryptographically random token of 32–512 UTF-8 bytes, consistent with the server's production token contract.

Optional provider secrets are mounted automatically when present:

| Environment variable | Secret Manager name |
|---|---|
| `GEMINI_API_KEY` | `gemini-api-key` |
| `GROQ_API_KEY` | `groq-api-key` |
| `OPENROUTER_API_KEY` | `openrouter-api-key` |
| `META_MODEL_API_KEY` | `meta-model-api-key` |
| `CLOUDFLARE_API_TOKEN` | `cloudflare-api-token` |
| `CLOUDFLARE_ACCOUNT_ID` | `cloudflare-account-id` |
| `STABILITY_API_KEY` | `stability-api-key` |
| `LM_STUDIO_API_TOKEN` | `lm-studio-api-token` |

The secret values must be copied from the approved production secret store by the repository owner. This workflow does not read or export Vercel environment variables. Do not paste secrets into issues, pull requests, source files or AI Studio prompts.

## GitHub repository variables

In **Settings → Secrets and variables → Actions → Variables** (repository scope) or the `cloud-run-backup` environment's Variables, configure the following. The workflow uses the `vars` context and the environment named `cloud-run-backup`:

| Variable | Required | Example |
|---|---:|---|
| `GCP_PROJECT_ID` | Yes | Google Cloud project ID |
| `GCP_REGION` | Yes | `asia-southeast1` |
| `GCP_WIF_PROVIDER` | Yes | Full Workload Identity Provider resource name |
| `GCP_DEPLOY_SERVICE_ACCOUNT` | Yes | Deployment service-account email |
| `GCP_RUNTIME_SERVICE_ACCOUNT` | Yes | Runtime service-account email |
| `GCP_CLOUD_RUN_SERVICE` | No | `mungil-engine-backup` |
| `GCP_ARTIFACT_REGISTRY_REPOSITORY` | No | `mungil-engine` |

The workflow does not create Google Cloud resources. Pre-create the APIs, Artifact Registry repository, service accounts, Workload Identity Federation provider, IAM bindings and Secret Manager secret. Keep the GitHub Environment named `cloud-run-backup`; configure environment approval rules if deployment approval is required.

## Environment inventory and evidence rules

| Environment/service | Repository evidence | What that evidence does not prove |
|---|---|---|
| GitHub Actions | Web/TypeScript, Android and Cloud Run workflow definitions are committed. | A workflow definition is not proof that its latest run passed. |
| Vercel | Canonical production host is documented as `https://mungil-engine.vercel.app/`; `vercel.json` pins region `sin1`. | Repository configuration does not prove the latest deployment is healthy or current. |
| Google Cloud Run | Dockerfile and gated GitHub Actions deployment workflow exist. | Container smoke tests do not prove a Cloud Run service was provisioned or deployed. A successful deploy job and live URL/health check are required. |
| Firebase / Google Cloud | Firebase client configuration and server-side integration code exist in the repository. | Client configuration does not prove Authentication, Firestore, Storage rules, IAM or production data flows are correctly configured. |
| Local development | Node.js 24, Bun 1.4.5, Vite, Express and Docker build/runtime paths are defined. | Local development support is not a public hosting deployment. |

Do not mark a hosting target as active solely because its configuration exists. Record the exact deployment URL, revision/commit, timestamp and health-test result from the provider or successful workflow run. Never copy secret values into this inventory.

## Deployment and verification

1. Merge the infrastructure PR to `main` only after its exact-head container build and smoke test pass.
2. Configure the Google Cloud APIs, service accounts, WIF trust, IAM bindings, GitHub variables and Secret Manager secret.
3. Run **Actions → Cloud Run Backup Deployment → Run workflow**, or push a later application change to `main`.
4. Confirm the deploy job succeeds and record the generated `https://…run.app` service URL from the workflow summary.
5. Verify `/api/health`, the frontend shell, `/api/ai/providers`, sign-in/user workflows, file import/export, image generation and other production paths using the actual configured credentials.
6. Repeat a controlled failover exercise with Vercel unavailable, then restore the primary route and verify recovery.

## Failover behavior and known limits

- Cloud Run is a separately deployed backup endpoint. This repository workflow does **not** configure automatic DNS failover or change the primary custom domain. Until a DNS/load-balancer failover policy is deliberately configured and tested, operators must use the Cloud Run URL or change routing manually.
- Vercel and Cloud Run do not share in-memory process state. Generation job records, MCP sessions and process-local rate-limit counters can be lost on restart and are not replicated between hosts. Do not assume an in-flight generation or MCP session survives a host switch.
- The open shared Redis quota work (PR #179 at the time this document was authored) is separate from this deployment adapter. Merge and verify a shared quota store before treating cross-host quotas or spend ceilings as globally consistent.
- The app's durable user/project storage must remain on an explicitly shared external service. A Cloud Run container filesystem is not durable storage. Do not store user assets or production database state only inside the container.
- Optional AI provider functionality is available only when its matching Secret Manager secret exists and the runtime service account can access it. A healthy HTTP response alone does not prove that an upstream AI provider is reachable or has quota.
- Cloud Run scales to zero by default in this configuration; the first request after idle time can have cold-start latency. Increase minimum instances only after measuring latency and accepting the cost.
- The default proxy trust remains zero until the Cloud Run forwarding-header chain has been verified with real requests. Do not set `MUNGIL_TRUST_PROXY_HOPS` to an assumed value; an incorrect hop count can permit IP spoofing or collapse all clients into one rate-limit bucket.
- A successful image build and smoke test are necessary but not sufficient for production release. Run the complete browser, API, auth, provider, file, abuse-control and recovery checks.

## Google AI Studio project

The AI Studio project URL supplied for this work is account-scoped and is not readable through the repository integration used here. No claim is made that its workspace was imported, edited or deployed.

If you continue using that project, connect it to the same GitHub repository and use a dedicated feature branch plus pull request. Review every generated change before merging to `main`. Do not allow a second AI Studio workspace to become an independent source of truth or to commit secrets. For the live backup, use the GitHub Actions → Cloud Run path documented above.

## Official references

- [Google AI Studio app deployment overview](https://cloud.google.com/use-cases/how-to-build-an-app-with-ai)
- [Cloud Run for AI-assisted developers](https://docs.cloud.google.com/run/docs/ai/cloud-run-for-ai-assisted-developers)
- [Cloud Run deployment options](https://docs.cloud.google.com/run/docs/deployment-options-for-services)
- [Deploy from source code](https://docs.cloud.google.com/run/docs/deploying-source-code)
- [Workload Identity Federation for GitHub Actions](https://github.com/google-github-actions/auth)
- [Cloud Run service configuration](https://docs.cloud.google.com/run/docs/configuring/services)
