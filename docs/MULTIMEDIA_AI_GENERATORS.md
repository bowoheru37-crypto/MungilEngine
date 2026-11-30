# MUNGIL Multimedia AI Generator Integration

## Objective
Add a provider-neutral generator workspace for **image, video, and audio** creation/editing, including prompt/reference inputs, provider/model selection, job status, retry/cancel, and local export. Preserve the existing engine and offline procedural generators.

## Architecture
- Android UI: generator workspace tabs (Image / Video / Audio), prompt, negative prompt, reference selection via Android Storage Access Framework, presets, output gallery.
- Core contracts: `MultimediaGenerator.kt` defines media kinds, generation modes, requests, provider descriptors, job states and registry.
- Provider adapters: each provider implements `MultimediaGeneratorProvider`; adapter is enabled only after credentials, backend and capability checks.
- Secure gateway: optional server/proxy handles provider secrets, quota, abuse controls, provider routing and retries. Never place secret API keys in APK, repository or client logs.
- Job lifecycle: Idle -> Queued -> Running -> Completed/Failed; cancellation and retry only when provider supports them. Persist job metadata, not secret credentials.
- Export: save outputs using SAF; include source prompt, provider/model, generation settings, seed and attribution/license metadata when available.
- Fallback: keep existing procedural image/audio/video and offline tools available; no silent provider substitution.

## UI/UX requirements
- Lightweight Compose UI and lazy lists; avoid heavy previews and auto-play media.
- Reference images/audio/video are optional and permission-scoped.
- Display provider availability, estimated cost/credits where API provides it, limitations and license.
- Include progress, cancel, retry, error diagnostics, and clear empty/offline states.
- Low-memory mode: small thumbnails, deferred decoding, no background generation without explicit consent.

## Provider/model candidates (adapter integrations; not hard-coded claims of availability)
- Image: ComfyUI workflows, Diffusers-based backend, provider APIs with image generation/editing and reference support.
- Video: ComfyUI video workflows and compatible hosted text/image-to-video APIs; provide assembly/editing pipeline.
- Audio: AudioCraft/MusicGen or ACE-Step backend for music; TTS backend; sound effects workflow.
- Media assembly: FFmpeg backend only where licensed/configured; native Android alternatives where practical.

## Implementation status
- Provider-neutral Kotlin contracts added.
- A Compose panel is connected to Studio > Generators > AI Multimedia.
- A real HTTP client adapter submits, polls and cancels jobs against a user-configured gateway.
- The Android panel supports text prompts, negative prompts, model ID, aspect ratio and duration.
- Output currently exposes the returned URL and can export that URL as a text file; downloading media bytes and adding them to Asset Manager is still pending.
- Reference media upload, persistent job history, retry controls, credential vault, and built-in provider adapters are still pending.
- The gateway is user-supplied; no third-party provider is falsely marked as available.
- No APK build or device test has been run in this integration session.

## Source references and review
- ComfyUI: https://github.com/comfyanonymous/ComfyUI
- Diffusers: https://github.com/huggingface/diffusers
- AudioCraft: https://github.com/facebookresearch/audiocraft
- FFmpeg: https://github.com/FFmpeg/FFmpeg
- Android SAF: https://developer.android.com/training/data-storage/shared/documents-files
Review project license and each model/provider license before redistribution or commercial use.

## Implemented gateway wire contract

Configure a backend URL in the AI Multimedia panel. The client sends JSON to:
- `POST /v1/generations`: `{kind, mode, prompt, negative_prompt, aspect_ratio, duration_seconds?, seed?, model?, reference_uris[]}`
- `GET /v1/generations/{id}`: poll a job
- `DELETE /v1/generations/{id}`: cancel a job

Responses use `{id, status, progress?, output_url?, mime_type?, error?}`. Status values accepted by the client: queued/pending, running/processing, completed/succeeded/success, failed/error/cancelled. Remote gateways must use HTTPS. The Android app does not persist bearer tokens.

The adapter is provider-neutral; it is not itself a hosted AI model. To generate media, deploy a gateway that routes to a configured ComfyUI, Diffusers, AudioCraft/ACE-Step or other licensed provider/model. Provider setup, model weights, GPU resources, API billing and license obligations remain external.
