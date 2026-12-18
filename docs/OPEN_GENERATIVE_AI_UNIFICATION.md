# Open Generative AI → MungilEngine Unification

## Source and scope

- Source archive: `Open-Generative-AI-main.zip`
- Upstream: https://github.com/Anil-matcha/Open-Generative-AI
- License: MIT; preserve the upstream copyright and permission notice for any copied substantial portions.
- Archive inventory: 266 files across 340 ZIP entries.
- Top-level source areas include `app/`, `components/`, `electron/`, `lib/`, `packages/`, `public/`, `src/`, `tests/`, `scripts/`, `messages/`, and `build/`.

## Integration rule

This is a source-integration effort, not a second application installation. Do not copy the upstream Next.js/Electron application root, package manifests, lockfiles, deployment configuration, or runtime entry points into the MungilEngine root. Do not create a parallel provider registry, generation pipeline, job lifecycle, asset graph, auth system, or studio shell.

Each upstream capability must be mapped to its existing MungilEngine owner, adapted to current contracts, and covered by tests before it is merged. Where an owner already exists, extend it rather than importing a duplicate implementation.

## Initial owner mapping

| Upstream capability / source area | Existing MungilEngine owner to inspect and extend |
|---|---|
| Shared studio model catalog and capability metadata (`packages/studio/src/models.js`, `modelCapabilities.js`) | `src/engine/aiProviderRegistry.ts`, `src/engine/imageGenerationProviders.ts` and existing media contracts |
| Image/video/lip-sync studio components | Existing media studio components and generation UI; no second studio shell |
| Input contracts and multi-image handling (`imageInputContracts.js`, `videoMediaInputs.js`) | `src/engine/assetIntake.ts` and existing asset contracts |
| Generation lifecycle and polling | Existing AI job/pipeline lifecycle; no parallel orchestrator |
| API client / Muapi integration (`muapi.js`) | Existing backend/provider adapters; secrets must remain server-side |
| Workflow studio | Existing planner and asset graph issues (#205, #211), not a separate workflow runtime |
| Browser API-key modal/persistence | Do not port as-is; use the server-owned Provider Vault and never reintroduce plaintext browser key storage or provider-secret headers |

## Required reconciliation before code import

1. Inventory every upstream file and classify it as reusable logic, UI reference, platform-specific shell, generated/build output, binary asset, submodule, or configuration.
2. Compare each reusable module with the current MungilEngine owner and contract.
3. Resolve duplicates by extending the canonical owner; do not retain two implementations.
4. Check all transitive dependencies against repository constraints. Do not add Zod or LM Studio SDK.
5. Preserve Android API 21 compatibility where code is shared with Android.
6. Audit auth, secret handling, upload paths, SSRF, path traversal, XSS, and untrusted provider/model metadata.
7. Preserve MIT notices for copied or adapted substantial portions and retain third-party notices.
8. Add focused unit/integration tests and run relevant CI before merging.

## Explicit exclusions from a blind root-level copy

- Upstream Next.js/Electron application shell and entry points.
- Upstream `package.json`, lockfile, build/deploy configs, and submodule wiring.
- Browser BYOK/localStorage/cookie API-key persistence and direct browser provider-secret headers.
- Any second model registry, provider router, job orchestrator, asset registry, or workflow runtime.
- Generated outputs, caches, release binaries, and files whose provenance or licensing is unclear.

## First code adaptation — generation polling

The upstream `packages/studio/src/utils/generationLifecycle.js` retries transient network and server failures while polling asynchronous generation jobs. This behavior was compared with the existing Mungil video SDK and adapted into its existing owner rather than adding another lifecycle module:

- `src/engine/mungilVideo.ts`: bounded retry handling for network errors and HTTP 408/425/429/500/502/503/504 while polling signed jobs; three transient retries with bounded exponential delay; existing overall timeout and cancellation behavior retained.
- `src/engine/mungilVideo.test.ts`: coverage for recovery after a transient HTTP failure plus network failure, and for exhausting the retry budget.

The adaptation intentionally does not port upstream `localStorage` job persistence, API-key handling, or its independent polling runtime.

## Second code adaptation — structured camera optics

The upstream `src/lib/promptUtils.js` provides camera/lens/focal-length/aperture prompt enrichment. The compatible behavior is now represented in the existing prompt contract:

- `src/engine/promptTemplates.ts`: optional typed `lens`, `focalLengthMm`, and `aperture` fields are composed with the existing `camera` field into the existing prioritized `CAMERA / OPTICS` section. Focal length is accepted only when finite and within 0–2000 mm; the original user brief and prompt budget rules remain authoritative.
- `src/engine/promptTemplates.test.ts`: tests verify all four optics values are included and non-finite focal lengths are ignored.

The upstream standalone prompt maps, preset list, and duplicate prompt composer are not imported.

The related upstream `src/components/CameraControls.js` interaction is adapted as compact responsive controls in the existing `src/components/UnifiedMediaStudio.tsx`; the selected values are passed through `server.ts` into the existing image prompt contract. The source's carousel-specific camera asset WebPs are not copied because their individual asset provenance and visual rights have not been separately verified. `src/engine/serverHttp.integration.test.ts` verifies that the selected optics reach the Gemini request prompt.

## Third code adaptation — first/last video frames

The upstream `packages/studio/src/videoMediaInputs.js` distinguishes a start/end keyframe workflow from a multi-reference image list. The compatible keyframe behavior is now integrated into the existing Mungil video path:

- `src/engine/mungilVideo.ts`: optional ending-frame data and MIME contract, requiring a starting frame and enforcing a combined 2.4 MB base64 budget; `toGeminiOmniVideoInput` emits text, start frame and end frame in the documented order.
- `server.ts`: validates the ending frame's PNG/JPEG/WebP byte signature before forwarding it to Gemini.
- `src/components/UnifiedMediaStudio.tsx`: adds an online Gemini-only ending-frame upload, preview and remove control; the offline renderer does not advertise unsupported keyframe behavior.
- `src/engine/mungilVideo.test.ts`: covers start/end frame normalization, invalid MIME, missing start frame, combined size bounds and provider input ordering.

This is grounded in the official Gemini Omni 1.2 API documentation, which specifies two image inputs with a text prompt for first/last-frame video generation: https://docs.cloud.google.com/gemini/platform/models/video/generate-videos-from-first-and-last-frames. Generic multi-reference lists, other providers' model workflows and upload-by-URL behavior remain excluded until an adapter explicitly supports them.

## Fourth code adaptation — reference image workflow

The upstream video workflow supports visual reference attachments. The official Gemini Platform reference workflow confirms Gemini Omni 1.2 accepts reference images or videos; this adaptation intentionally enables images only:

- `src/engine/mungilVideo.ts`: `referenceImages` accepts 1–3 PNG/JPEG/WebP images, validates each base64 payload and MIME, enforces a combined 2.4 MB budget, and rejects mixing reference mode with start/end keyframes.
- `server.ts`: verifies each reference image's actual PNG/JPEG/WebP byte signature before forwarding.
- `src/components/UnifiedMediaStudio.tsx`: multiple image upload, deduplication, bounded count/size, preview and removal; reference mode replaces keyframes and is only exposed for online Gemini video generation.
- `src/engine/mungilVideo.test.ts` and `src/engine/serverHttp.integration.test.ts`: validate count, MIME, base64, size, workflow conflicts, input ordering and API-boundary signature rejection.

Official capability reference: https://docs.cloud.google.com/gemini/platform/models/video/generate-videos-from-references. Reference video uploads remain disabled because the current Mungil media request is a bounded image-base64 JSON contract, not a streaming video-upload transport.

## Remaining source areas and explicit disposition

- `packages/studio/src/models.js`, provider-specific model/parameter files and `models_dump.json`: no bulk import. They are a Muapi-specific catalog; a model is not enabled until a Mungil-owned provider adapter, secret resolution, capability schema and tests exist.
- `packages/studio/src/imageInputContracts.js`: mask, garment, watermark and other auxiliary image inputs remain unported because the current Mungil Gemini image adapter exposes a single source-image edit contract, not those model-specific payloads.
- `packages/studio/src/videoWorkflows.js`: `animate_image` already maps to the existing video generation path; `keyframes` is now implemented above. `references` is now implemented for up to three reference images on Gemini Omni 1.2; reference video, `edit_video`, `extend_uploaded_video` and `motion_transfer` remain disabled without a matching Mungil adapter and bounded media transport.
- `packages/studio/src/muapi.js` and `src/lib/muapi.js`: protocol reference only. No Muapi provider is added in this change; server-side credential resolution and Provider Vault ownership must be designed and reviewed first.
- `src/lib/pendingJobs.js`: excluded because browser `localStorage` is not a durable source of truth and duplicates Mungil's server-owned job lifecycle.
- `src/lib/uploadProxyTarget.js`: security reference only; do not replace the existing Mungil upload proxy or its SSRF, DNS, signature and size protections with the archive's host allowlist.
- `electron/**`, `build/local-ai/**`, `src/lib/localInferenceClient.js` and Wan2GP modules: excluded from the browser/Android engine. They form a desktop Python/GPU runtime and do not replace the server/VPS Ollama direction.
- Standalone Next.js/Vite shells, Electron entry points, studio components, Tailwind/Vite/Next configs, lockfiles, submodule wiring and generated build outputs remain excluded. Their useful UX is adapted only into existing MungilEngine screens.
- `public/assets/cinema/**` and documentation demo media remain excluded pending individual provenance and rights review; camera controls use text options instead.

## Fifth code adaptation — image reference inputs

The upstream `packages/studio/src/imageInputContracts.js` supports model-aware image attachments. Its compatible visual-reference subset was merged into MungilEngine's existing Gemini image route by PR #469 (`d9b54b19792be00260887e4d36c13fc45527447d`):

- `src/components/UnifiedMediaStudio.tsx`: Nano Banana 3-only multi-image upload, deduplication, 768px decode bound, preview/removal and a combined source-plus-reference 2.4 MB budget. Reference controls are not shown for the Lite image model because Google documents that it is not optimized for multiple reference images.
- `server.ts`: validates 1–3 reference images, strict base64, PNG/JPEG/WebP signatures, model support and combined request size before calling Gemini. References are passed as additional `inlineData` parts; the existing source image remains the primary edit image.
- `src/engine/serverHttp.integration.test.ts`: verifies multiple references reach Gemini and that unsupported model, MIME and signature combinations are rejected.

Official Google image-generation documentation: https://ai.google.dev/gemini-api/docs/image-generation. This adaptation does not import provider-specific masks, garment inputs, watermarks or unsupported model contracts.

This disposition covers the measured 266-file archive at the time of upload. It does not claim that every upstream feature is available in MungilEngine; unsupported workflows remain visibly unsupported rather than being exposed as nonfunctional controls.

## Current state

The integration baseline documentation is merged to `main`. The first three compatible behavior adaptations were merged by PR #467 as `c8bf2fd5386c6aa4895f2da134daf7f37a998c50`; Gemini video reference images were merged by PR #468 as `ed83b99ad2a7c71f556bf43bc14f522ec08df417`; Gemini image reference inputs were merged by PR #469 as `d9b54b19792be00260887e4d36c13fc45527447d`. All three passed Web/TypeScript tests, type-check and production builds on Node 22/24/26, all CodeQL jobs, Dependency Review and Cloud Run image build/smoke. Android scope classification passed; native Android/API 21/instrumentation jobs were skipped because no Android source files changed. Post-merge browser image-intake hardening PR #470 was also merged as `9815cbbdcf8b9d85f6fd2d61af868593356050bf`, bounding reads before allocation and sequential reference decoding. Remaining source areas are classified below and are not claimed integrated.
