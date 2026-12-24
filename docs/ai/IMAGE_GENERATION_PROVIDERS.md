# Image Generation Providers

This document describes the executable image-generation path used by Generator Studio and `POST /api/images/generate`.

## Constructive drawing system

Generator Studio now creates a deterministic, category-aware construction plan before local raster or external provider rendering. The planner combines gesture-first construction, proportional masses and orientation, interlocking planes, dynamic anatomy, and observational silhouette / negative-space checks. It classifies humanoid, animal, creature, plant, building, furniture, vehicle and generic object prompts and includes category-specific structure, proportion, perspective and validation guidance.

The local Fast Forge now has explicit category-specific low-resolution drawing passes for non-humanoid subjects. This remains a stylized pixel rasterizer: the planner enriches prompts and construction order, but does not claim production-grade anatomy, CAD geometry, photoreal synthesis, scanned detail or physically based 3D meshes. Category classification is deterministic and lexical; ambiguous prompts can fall back to the generic object plan. User constraints remain authoritative.

## Provider modes

- `local-fast-raster`: Mungil's deterministic Loomis/procedural raster renderer. It is lightweight and offline-capable, but is not a diffusion model.
- `stable-diffusion-webui`: local AUTOMATIC1111-compatible or Forge `/sdapi/v1/txt2img` endpoint.
- `comfyui`: local ComfyUI API workflow, using an exported API-format workflow and explicit node-ID mapping.
- `cloudflare-workers-ai`: Cloudflare Workers AI image model adapter. Default model: `@cf/black-forest-labs/flux-2-dev`. Supported model overrides are FLUX.2 Dev, FLUX.2 Klein 4B, and FLUX.2 Klein 9B; the Klein variants use their fixed four-step process.
- `stability-ai`: Stability AI Stable Image Core API.
- `pollinations-ai`: Pollinations OpenAI-compatible `POST /v1/images/generations` adapter. It requires a server-side `sk_` secret key, uses one backend-configured model (default `black-forest-labs/flux.1-schnell`), requests bounded base64 output and validates image signature, format, dimensions and byte size before caching. Model support and seed behavior vary; successful HTTP responses do not prove that a model used every requested parameter.
- `auto`: tries configured executable providers without silently claiming that a text-only model generated an image. On Vercel it selects one configured reachable public HTTPS inference endpoint or hosted provider within the function time budget; on self-hosted deployments it can route to private local inference endpoints. Use `local-fast-raster` explicitly for the offline fallback.

The provider registry's `implementedTasks` lists only adapters actually implemented here. `capabilities` may include upstream features not yet wired into Mungil.

Pollinations is account- and model-dependent, not a guaranteed free service. Explicit provider selection is an opt-in to the configured Pollinations account's terms and possible charges. In `auto` mode it is skipped while `MUNGIL_AI_FREE_ONLY=true`; it can be considered only when free-only routing is explicitly disabled and the server key is configured. The backend never accepts a Pollinations key from browser/mobile request headers. Its `sk_` secret remains in server environment/secret storage; Pollinations `pk_` App Keys are not API request credentials and require the separate OAuth/device authorization flow. The configured model is locked server-side so request bodies cannot select a different model or fan out across a comma-separated model list.

## Server-side configuration

Never put provider credentials in browser code, Android resources, or committed files.

| Provider | Environment |
|---|---|
| Stability AI | `STABILITY_API_KEY` |
| Pollinations | `MUNGIL_T2I_02_API_KEY` (required server-only secret), optional `MUNGIL_T2I_02_MODEL` (defaults to `black-forest-labs/flux.1-schnell`) |
| Cloudflare | `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, optional `CLOUDFLARE_IMAGE_MODEL` |
| Stable Diffusion WebUI / Forge | `STABLE_DIFFUSION_WEBUI_URL`, optional `STABLE_DIFFUSION_WEBUI_USERNAME`, `STABLE_DIFFUSION_WEBUI_PASSWORD` |
| ComfyUI | `COMFYUI_BASE_URL`, `COMFYUI_WORKFLOW_JSON`, `COMFYUI_NODE_MAP_JSON` |

Local HTTP endpoints are accepted only for loopback, Android emulator host, and private IPv4 networks. Other remote endpoints must use HTTPS. URLs with credentials, query strings, fragments, or non-root paths are rejected. The endpoint is server configuration, never user input. Vercel-hosted functions cannot reach private LAN inference services; use a public HTTPS inference endpoint there, or run the gateway on the same LAN as local Stable Diffusion/ComfyUI. The serverless request budget is bounded, so only one configured reachable provider is attempted in auto mode.

### ComfyUI setup

1. In ComfyUI, export the workflow in **API format** (not the normal UI workflow JSON).
2. Set `COMFYUI_WORKFLOW_JSON` to the complete API workflow JSON.
3. Set `COMFYUI_NODE_MAP_JSON` to a JSON object mapping semantic roles to the node IDs from that workflow.

Example node map (replace IDs with IDs from your own exported workflow):

```json
{
  "positivePrompt": "6",
  "negativePrompt": "7",
  "sampler": "3",
  "latent": "5",
  "checkpoint": "4"
}
```

The mapped positive/negative prompt nodes must expose a `text` input. The optional `checkpoint` node must expose `ckpt_name` when a model override is requested. The sampler node must expose `seed`, `steps`, `cfg`, `sampler_name`, `scheduler`, and `denoise`. The latent node must expose `width` and `height`. The adapter submits to `/prompt`, polls `/history/{prompt_id}`, and retrieves the generated image through `/view`. This follows ComfyUI's official server routes and API examples.

## Studio per-session API key input

Generator Studio exposes an optional session-only API key field when Stability AI or Cloudflare Workers AI is selected. The key is sent in request headers to the Mungil backend and injected only into the matching provider adapter for that one image-generation request. Cloudflare also requires an account ID. Switching image providers clears the entered key/account ID.

The generated image is the connection test: success requires the upstream request to return valid image bytes, a supported image MIME type, a valid image signature and bounded dimensions. The Studio reports the actual provider/model and applied/ignored parameters. This is stronger than merely checking whether a key string is present.

Provider responses also expose `decodeStatus`. PNG outputs up to 2048×2048 are inflated and decoded through the existing bounded headless PNG decoder; decoded dimensions and RGBA byte length must match the inspected PNG dimensions or the provider result is rejected. Malformed compressed image data therefore cannot pass on a PNG signature/chunk header alone. `decodeStatus: 'structure-only'` is returned for WebP/JPEG and PNG outputs above the headless decoder ceiling: these still have bounded bytes, SHA-256, signature/container and dimension checks, but are **not** represented as pixel-decoded. The existing `verificationStatus: 'artifact-validated'` means byte/container validation, not perceptual quality or universal decoder coverage; consumers must read `decodeStatus` before claiming pixel decode.

Per-session credentials are not written to localStorage, project records, API responses or server environment. Use HTTPS for deployed environments and avoid logging custom request headers at reverse proxies. Local Stable Diffusion/Forge and ComfyUI still require their endpoint/workflow configuration on the server; their endpoint URLs are never accepted from browser input. Do not send an image-provider key while Auto or Local Fast Forge is selected.

Generator Studio may optionally send `promptProfile` with one of `image`, `sprite`, or `texture`. The server applies the matching shared prompt template before provider dispatch. If omitted, the original prompt is preserved unchanged. Reference-image editing/background removal through the Gemini image route use separate source-preserving prompt profiles.

## Production DAG integration

The canonical production executor can route `image`, `sprite` and `vfx` tasks through this provider registry when server-side `MUNGIL_IMAGE_ONLINE_GENERATION=true`. It selects the shared `image`, `sprite` or `texture` prompt profile from the compiled task, forwards the task's positive/negative prompt, effective run-scoped seed and cancellation signal, and accepts only PNG/WebP output. Returned bytes are independently verified by the production pipeline before persistence. Provider failures remain visible task failures; the pipeline does not silently replace a failed online request with a procedural image.

When the flag is false or absent, the production DAG retains its explicit deterministic offline fallback. The fallback is a low-resolution procedural blockout, not an image diffusion model. Scene raster generation uses its separate `MUNGIL_SCENE_ONLINE_GENERATION` opt-in.

## Parameter contract

The canonical request fields sent by Generator Studio are:

- prompt and negative prompt
- provider and optional model/checkpoint
- base seed and variation salt
- width and height derived from selected aspect ratio
- sampling steps, CFG scale, guidance scale
- sampler, scheduler, denoise strength
- aspect ratio and style preset
- full GenerationContext, synthesized into the positive prompt

Adapters report `appliedParameters` and `ignoredParameters`. A parameter is not silently advertised as active when the selected model API does not support it.

Cloudflare FLUX.2 uses `multipart/form-data`, not JSON. FLUX.2 Dev accepts prompt, seed, width, height, guidance, and steps; FLUX.2 Klein 4B/9B accept prompt, seed, width, height, and guidance with a fixed four-step process. The adapter sends only the parameters supported by the selected model.

Stability Stable Image Core uses multipart form data and produces a 1.5-megapixel image. It accepts aspect ratio, negative prompt, seed, style preset, and output format; it does not accept an arbitrary width/height, sampler, CFG, or step count. The adapter clamps its derived seed to the documented non-zero range, parses actual output dimensions, and records the provider-returned `seed` and `finish-reason` response headers.

| Parameter | Stable Diffusion WebUI / Forge | ComfyUI | Cloudflare FLUX.2 dev | Stability Core |
|---|---:|---:|---:|---:|
| Prompt | Yes | Yes | Yes | Yes |
| Negative prompt | Yes | Yes (mapped node) | No | Yes |
| Seed | Yes | Yes | Yes | Yes |
| Width / height | Yes | Yes | Yes | Via aspect ratio |
| Steps | Yes | Yes | Yes | Not exposed by Core |
| CFG scale | Yes | Yes | Guidance scale is used | Not exposed by Core |
| Sampler / scheduler | Yes | Yes | Model default | Model default |
| Denoise | Not used for txt2img | Yes | Not exposed | Not exposed |
| Style preset | Not exposed by this endpoint | Not exposed by adapter | Not exposed by adapter | Yes |
| Reference image / img2img | Not exposed by adapter | Workflow must be extended | Not exposed by adapter | Separate endpoint required |

## Variation and reproducibility

The base seed remains user-controlled. Each generation receives a cryptographically random variation salt when the caller omits one. The effective diffusion seed is derived from SHA-256 of `baseSeed:variationSalt`, then passed to the selected image model's actual seed parameter. The salt is also used by Concept Diversifier to synthesize a different creative direction while preserving explicit prompt boundaries and GenerationContext.

- Same base seed + same salt + same model/workflow/settings: replay the same generation request.
- Same base seed + different salt: changes the actual model seed and creative variation input.
- Same prompt + same base seed + fresh salt: produces a new stochastic generation request.
- Provider, checkpoint, hardware, model version, and scheduler differences can still change reproducibility.

No diffusion API can mathematically guarantee that every output is visually unique. This implementation changes actual latent/sampler randomness and relevant conditioning inputs; it does not rely on checksum changes. Similar-looking images can still occur, and visual deduplication/retry scoring is a separate future enhancement.

## ComfyUI execution lifecycle

The self-hosted ComfyUI adapter uses the documented HTTP API contract:

1. Submit the exported API-format workflow to `POST /prompt`.
2. Poll `GET /history/{prompt_id}` with bounded response bytes and a bounded overall deadline.
3. Retrieve the selected generated image through `GET /view`.
4. Reuse Mungil's existing artifact byte, MIME, dimension, decode and SHA-256 validation before returning the image.

Cancellation is prompt-scoped: if the caller aborts after ComfyUI has accepted the prompt, Mungil sends best-effort `POST /interrupt` with that `prompt_id`, then preserves the canonical `IMAGE_GENERATION_ABORTED` result. Interrupt failure does not convert cancellation into success. The endpoint may only interrupt a currently running matching prompt; a queued prompt is not guaranteed to be removed by this operation.

The current adapter remains an image-output adapter. It does not yet expose ComfyUI WebSocket progress events, queue management, history browsing, model discovery, workflow-template discovery, image/mask uploads, or video/audio/3D execution. These must be implemented as capability-gated extensions of the existing provider/job/asset owners, with separate artifact validators; do not advertise them as available merely because ComfyUI itself supports them.

Reference API contract: [Comms routes](https://github.com/Comfy-Org/docs/blob/main/development/comfyui-server/comms_routes.mdx) and [ComfyUI server implementation](https://github.com/Comfy-Org/ComfyUI/blob/master/server.py). ComfyUI's GPL-3.0 application remains a separately installed process; this adapter communicates over HTTP and does not embed its Python runtime.

## Output and caching

Provider-generated images are returned as a data URL and cached as binary MPAK7 `texture` assets. Original encoded PNG/JPEG/WebP bytes are preserved; the engine does not mislabel compressed image bytes as RGBA pixels. Response metadata includes provider, model, effective seed, variation salt, applied parameters, ignored parameters, and the MPAK7 key. The current asset manager is a process-local 300 MiB LRU cache, not durable object storage; server restarts and serverless cold starts can discard cached entries. The generated data URL is still returned, and cache exhaustion is reported as a warning rather than discarding the image.

The local Fast Forge continues to cache its raw RGBA sprite buffer as an MPAK7 `sprite`.

## Limits and error behavior

- Prompt and negative prompt are bounded to 8,192 characters.
- Output image bytes are bounded to 12 MiB.
- Provider responses are streamed with size limits before being retained.
- Provider timeouts, invalid MIME types, unsafe URLs, invalid workflow maps, and missing credentials fail with explicit errors.
- `auto` falls through configured adapters, then reports all provider failures. It does not fabricate an image or misreport a local fallback as an AI provider.
- External image editing, reference-image conditioning, ControlNet, IP-Adapter, LoRA management, and asynchronous durable job storage are not claimed as implemented by this adapter set.

## References

- Hugging Face Diffusers, reproducibility and seeded random generators: https://huggingface.co/docs/diffusers/using-diffusers/reusing_seeds
- Cloudflare Workers AI, FLUX.2 Dev model and supported parameters: https://developers.cloudflare.com/changelog/post/2025-11-25-flux-2-dev-workers-ai/
- Cloudflare Workers AI, FLUX.2 Klein 4B fixed-step model: https://developers.cloudflare.com/changelog/post/2026-01-15-flux-2-klein-4b-workers-ai/
- Cloudflare Workers AI, FLUX.2 Klein 9B fixed-step model: https://developers.cloudflare.com/changelog/product/workers-ai/2/
- Stability AI REST API reference: https://docs.stability.ai/api-reference
- Stability AI Stable Image Core: https://docs.stability.ai/api-reference/generate/stable-image-core
- Pollinations image API: https://gen.pollinations.ai/docs/tag/image (OpenAI-compatible image generation, response format and current model catalog).
- Pollinations API authentication and key types: https://gen.pollinations.ai/docs (server secret-key requirements; App Keys require OAuth/device authorization).
- ComfyUI official server routes: https://github.com/Comfy-Org/docs/blob/main/development/comfyui-server/comms_routes.mdx
- ComfyUI official execution tests (prompt/history/view): https://github.com/Comfy-Org/ComfyUI/blob/master/tests/execution/test_execution.py
