# Open Generative AI archive inventory and reconciliation

Source archive: `Open-Generative-AI-main.zip` supplied in this conversation.
Upstream repository: https://github.com/Anil-matcha/Open-Generative-AI
Archive root: `Open-Generative-AI-main/`
Measured inventory: **266 files**, **340 ZIP entries** (including directory entries).

## Top-level inventory

| Source area | Files | Initial disposition |
|---|---:|---|
| `packages/` | 106 | Selective capability and component adaptation; do not import the standalone workspace or lockfiles |
| `app/` | 29 | Next.js shell/routes; not imported as a second application |
| `src/` | 32 | Legacy Vite application; inspect pure helpers only, avoid duplicate UI/runtime |
| `public/` | 22 | Review each asset for relevance, provenance, size and licensing before selective import |
| `tests/` | 19 | Port test cases only when they cover MungilEngine-owned behavior |
| `electron/` | 15 | Desktop-specific implementation; not a MungilEngine runtime replacement |
| `docs/` | 6 | Review for technical material and media rights |
| `components/` | 4 | Standalone shell/API-key UI; not imported as-is |
| `build/` | 3 | Platform packaging artifacts; excluded from the engine build |
| `messages/` | 3 | Localization source; adapt only through the existing MungilEngine i18n owner |
| `scripts/` | 3 | Review individually; do not copy packaging scripts wholesale |
| Root config/manifests | 24 | Next/Vite/Electron/npm workspace config, manifests, lockfiles and generated model dump; excluded from root merge |

## Capability map

| Upstream source | Existing MungilEngine owner | Reconciliation |
|---|---|---|
| `packages/studio/src/models.js` and provider-specific model files | `src/engine/aiProviderRegistry.ts`, `src/engine/imageGenerationProviders.ts` | Treat upstream model catalog as provider metadata, not executable support. Admit a model only after a Mungil adapter, schema, credential route and tests exist. |
| `packages/studio/src/modelCapabilities.js` | `src/engine/imageGenerationProviders.ts`, `src/engine/mungilVideo.ts`, `src/engine/assetIntake.ts` | Reuse the capability concepts; keep Mungil-owned bounded validation and media contracts authoritative. |
| `packages/studio/src/imageInputContracts.js` | `server.ts`, `src/components/UnifiedMediaStudio.tsx`, `src/engine/serverHttp.integration.test.ts` | Nano Banana 3 multi-image references merged by PR #469 with strict base64/MIME signatures, 1–3 references, 768px decode bound and 2.4 MB combined source/reference budget. Provider-specific masks and auxiliary inputs remain excluded. |
| `packages/studio/src/videoMediaInputs.js` | `src/engine/mungilVideo.ts`, `src/components/UnifiedMediaStudio.tsx`, `server.ts` | Start/end keyframes merged by PR #467; 1–3 Gemini Omni reference images merged by PR #468. |
| `packages/studio/src/utils/generationLifecycle.js`, `src/lib/pendingJobs.js` | Existing production job lifecycle, run journal and backend pipeline | Do not port browser localStorage job persistence as a second source of truth. |
| `packages/studio/src/muapi.js`, `src/lib/muapi.js` | Existing server-side provider adapters and `server.ts` | Reuse protocol ideas only. Provider credentials must be resolved server-side through Provider Vault, never browser BYOK headers. |
| `packages/studio/src/videoWorkflows.js`, `videoToolCapabilities.js` | Existing planner / asset graph / video contracts | `animate_image` maps to existing generation; `keyframes` maps to Gemini Omni start/end frames; `references` supports 1–3 bounded PNG/JPEG/WebP images. Reference video, edit, extend and motion-transfer remain disabled until matching provider adapters and bounded media transport exist; no parallel workflow runtime. |
| `packages/studio/src/components/*Studio.jsx`, `src/components/*Studio.js` | Existing MungilEngine studio UI and shared components | Port UX behavior and tests, not the standalone app shell or duplicate studios. |
| `electron/lib/localInference*`, `wan2gp*` | Existing provider/runtime adapters and Ollama direction | Evaluate deployment/runtime constraints separately; do not add Electron or LM Studio dependencies to the engine. |
| `src/lib/uploadProxyTarget.js` | Existing upload proxy and server safety boundaries | Security review only; retain MungilEngine's stricter URL, SSRF, content-signature and byte-limit controls. |
| `src/lib/promptUtils.js` | `src/engine/promptTemplates.ts`, `src/engine/aiPromptRouter.ts` | Merge only missing prompt transformations into existing prompt templates; do not add a parallel prompt composer. |

## Explicit duplicate/conflict decisions

- Keep MungilEngine's Vite + Express + TypeScript runtime and current package manifest. Do not copy the upstream Next.js root app, Electron entry points, Tailwind configuration, lockfiles or workspace manifests.
- Keep one provider registry, one credential vault, one request adapter per supported provider, one job lifecycle, one asset intake/registry and one workflow planner/graph.
- Do not import upstream browser API-key persistence (`persistKey.js`, `ApiKeyModal.js`) or `x-api-key`/browser BYOK transport. It conflicts with the server-owned Provider Vault migration.
- Do not add Zod or LM Studio SDK. Do not add desktop-only dependencies to the browser/Android-compatible engine.
- Upstream model IDs and counts are not proof of MungilEngine integration. Unimplemented upstream models remain unsupported until independently validated.
- Preserve MungilEngine's API 21 compatibility and bounded memory/network limits.

## Merge gates

1. Each imported behavior has one named MungilEngine owner and no competing implementation.
2. Model metadata is normalized and validated; no arbitrary upstream endpoint URL is trusted.
3. All provider calls use server-owned credentials; no secret enters browser storage, client config, logs or provider headers from untrusted client input.
4. Media uploads enforce size, MIME/signature, URL/SSRF and path limits before decoding or forwarding.
5. Jobs use the canonical lifecycle, durable state and cancellation semantics.
6. Tests cover positive, malformed, oversized, unsupported, timeout, cancellation and provider failure paths.
7. MIT notice is retained for copied/adapted substantial portions; all transitive licenses are checked.
8. Required TypeScript, web, security, dependency, Android API 21 and runtime checks pass before merge.

## Implemented adaptation tracking

| Upstream source | MungilEngine files changed | Status |
|---|---|---|
| `packages/studio/src/utils/generationLifecycle.js` — transient polling retry behavior only | `src/engine/mungilVideo.ts`, `src/engine/mungilVideo.test.ts` | Merged by PR #467 as `c8bf2fd5386c6aa4895f2da134daf7f37a998c50`; Node 22/24/26 unit tests, type-check and builds passed. Upstream browser persistence, API-key handling and separate polling runtime were excluded. |
| `src/lib/promptUtils.js` and `src/components/CameraControls.js` — camera/lens/focal-length/aperture enrichment and controls | `src/engine/promptTemplates.ts`, `src/engine/promptTemplates.test.ts`, `src/components/UnifiedMediaStudio.tsx`, `server.ts`, `src/engine/serverHttp.integration.test.ts` | Merged by PR #467; existing prompt IR and media studio are the sole owners. Request values reach Gemini prompt. Source carousel assets and duplicate prompt composer excluded. |
| `packages/studio/src/videoMediaInputs.js` and the video-reference portion of `modelCapabilities.js` | `src/engine/mungilVideo.ts`, `src/engine/mungilVideo.test.ts`, `src/components/UnifiedMediaStudio.tsx`, `server.ts`, `src/engine/serverHttp.integration.test.ts` | Start/end keyframes merged by PR #467; 1–3 Gemini Omni reference images merged by PR #468, with MIME signature checks, 768px decode bounds and 2.4 MB combined base64 cap. Reference videos remain excluded. |
| `packages/studio/src/imageInputContracts.js` | `server.ts`, `src/components/UnifiedMediaStudio.tsx`, `src/engine/serverHttp.integration.test.ts` | Nano Banana 3 visual references merged by PR #469 with strict base64/MIME signature checks, 1–3 references, 768px decode bound and 2.4 MB combined source/reference budget. Provider-specific masks and auxiliary inputs remain excluded. |

## Current integration state

This archive inventory is an audit artifact, not a claim that all 266 files have been copied or integrated. The archive contains multiple standalone application shells and overlapping provider, media, workflow, storage and UI layers. Blindly importing those files would create the duplicate systems this reconciliation is intended to remove. Five compatible behaviors are merged into existing MungilEngine owners across PRs #467–#469: video lifecycle retry, cinematic prompt controls, first/last video frames, Gemini video reference images, and Nano Banana image references. PR #470 then hardened the browser image intake path with pre-read file bounds and sequential reference decoding. The remaining source areas have explicit dispositions in the integration document; unsupported provider-specific features, Muapi credentialed endpoints, desktop runtimes and duplicate application shells are not represented as completed.
