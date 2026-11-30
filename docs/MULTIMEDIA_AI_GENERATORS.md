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
- Provider-neutral contracts added.
- UI integration, provider adapters, secure gateway, storage/export gallery, and end-to-end tests are **not yet connected**. Do not mark providers READY until real adapter tests pass.

## Source references and review
- ComfyUI: https://github.com/comfyanonymous/ComfyUI
- Diffusers: https://github.com/huggingface/diffusers
- AudioCraft: https://github.com/facebookresearch/audiocraft
- FFmpeg: https://github.com/FFmpeg/FFmpeg
- Android SAF: https://developer.android.com/training/data-storage/shared/documents-files
Review project license and each model/provider license before redistribution or commercial use.
