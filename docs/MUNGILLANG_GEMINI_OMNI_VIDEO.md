# MungilLang Gemini Omni Video Integration

**Status:** implementation branch; production acceptance is conditional on exact-head CI and provider-backed smoke tests. This document describes the implemented contract, not a claim that those gates have already passed.

## Architecture and compatibility

Mungil video is an optional, provider-backed domain service. The language compiler remains the owner of syntax, type checking, canonical Typed IR, bytecode, verifier, optimizer and deterministic execution. Video jobs are represented as a bounded, typed sidecar manifest compiled beside a regular MungilLang project. The compiler does not insert network instructions into MBIN2, MGC1, WASM or the C99 VM.

The boundary is deliberate:

1. `compileMungilProject()` compiles the user's ordinary `.mg` modules with the existing canonical compiler and import allowlist.
2. `compileMungilVideoProject()` validates up to 16 video-job declarations, normalizes provider-independent settings, checks dependencies and returns stable topological order.
3. `createMungilVideoSdk()` submits bounded JSON requests to the Mungil server. The API key remains server-side; the SDK polls short-lived signed job URLs and requests provider cancellation when the caller aborts.
4. `executeMungilVideoJobs()` schedules the compiled sidecar sequentially by default, observes cancellation, and emits bounded lifecycle events.
5. The server starts a stored background Interaction, returns immediately with a signed job URL, polls status through short API calls (including queued, idle, in-progress, and file-processing states), signs the resulting file reference and streams provider media with HTTP range support. The Vercel API request therefore does not remain open for the model generation duration.
6. Video Studio previews the media and optionally caches small outputs in the existing AssetRegistry.

No existing binary format or VM capability is reinterpreted. A future first-class `video.generate` source-language construct would require a versioned AST/IR/effect design and backend conformance work; it is intentionally not implied by this sidecar API.

## Provider contract

The current provider adapter targets `gemini-omni-1.2-flash` through Google's Interactions API. Inputs may be text-only or one PNG, JPEG or WebP reference image plus text. Supported controls are portrait/landscape aspect ratio, whole-second durations from 3 through 15 seconds, and 360p/720p/1080p/4K output.

For outputs larger than the JSON-friendly threshold, the server requests `delivery: "uri"` and `store: true`, polls the returned Google Files resource until `ACTIVE`, and exposes only a signed Mungil download reference. Smaller inline output can use the base64 fallback. The model's audio is part of the generated video result; Mungil does not yet expose a separate stem/audio-track editing API for this feature.

## Security

- Gemini credentials are read only by the server and never sent in browser request bodies or returned provider metadata.
- Request normalization rejects unknown content kind, invalid dimensions, non-integer/out-of-range duration, malformed base64, unsupported MIME types and oversized source images.
- The video route reuses the existing exact-origin/Bearer auth, rate-limit, in-flight concurrency, upstream budget and no-store middleware.
- File IDs are grammar-checked and signed with HMAC-SHA256, with a 24-hour expiry bound into the signature. Expired or overlong references are rejected before any provider request. Signatures are compared with `timingSafeEqual`.
- Download routes reject invalid signatures, proxy only the fixed Google Generative Language API host, and forward bounded single/multiple byte-range syntax to support seeking.
- Configure `MUNGIL_VIDEO_PROXY_SECRET` as a stable random secret of at least 16 characters. If absent, the server falls back to `MUNGIL_API_TOKEN` and then `GEMINI_API_KEY`; a dedicated secret is preferred. Do not use a `VITE_*` variable for secrets.
- Provider video resources are Google-hosted. The Mungil proxy does not copy the entire video into Node memory.

## Device adaptation

- The Studio defaults to 360p to reduce bandwidth, decode cost and cache pressure on entry-level hardware.
- 720p, 1080p and 4K remain explicit opt-ins for hardware/network capable devices.
- Generation requests are serialized by the sidecar runtime; cancellation is supported through AbortSignal.
- Local AssetRegistry caching is best-effort and limited to 24 MiB. Larger clips stay provider-hosted and stream through the signed route rather than being copied into mobile heap or IndexedDB.
- Playback uses the browser media element so decoding/hardware acceleration is delegated to the platform WebView/browser. Unsupported codecs or unavailable provider output remain visible errors, not silent fake media fallbacks.
- The provider SDK is transport-based and can be called by web, Android, desktop or other clients that can access the same authenticated HTTP API. Native Android Media3 and desktop-specific video player bindings are separate adapter work, not claimed by this web Studio integration.

## Known deployment considerations

- Browser-to-server media downloads use a separate streaming fetch path without the short AI request timeout, and support HTTP byte ranges.
- The current job sidecar schedules within the current process. Gemini background Interactions are stored by Google and can be polled or cancelled while still running; a cancellation request after the provider has completed cannot undo the result or any charges. Mungil's signed job URLs expire after 24 hours. This is not a Mungil-owned durable job database or an offline media archive.
- For horizontal scale or serverless deployments, Google-hosted signed references avoid local file affinity. For durable Mungil-owned history, thumbnails, retention control and offline playback, add an object-storage adapter and persistent job metadata store in a separate reviewed change.
- Do not promise cross-device persistence from the in-memory runtime or browser-local AssetRegistry.
- Live provider smoke testing requires a billing-enabled Gemini API key and consumes provider quota. CI uses deterministic tests and must not make paid generation requests.

## Verification

The deterministic suite covers request validation, image-to-video payload normalization, SDK background polling/cancellation, dependency ordering, HMAC media/job references and HTTP rejection of invalid duration/source MIME and forged job tokens. Exact-head Web/TypeScript CI, Android CI, CodeQL, dependency review and container smoke are release gates. A successful local contract test is not evidence that a real Gemini account has entitlement or quota.
