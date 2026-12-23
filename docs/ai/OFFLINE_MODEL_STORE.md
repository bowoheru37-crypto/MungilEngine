# Offline GGUF model store and downloader

**Status:** Phase 1 storage/import foundation is merged; resumable HTTPS downloader is proposed in the current PR. This is not a complete offline inference feature.

LocalModelStore persists GGUF files under an app-private directory and maintains a versioned JSON manifest. AndroidLocalModelStore is the Storage Access Framework bridge and uses Context.noBackupFilesDir/models so model weights are not included in Android backup payloads. LocalModelDownloader stages network transfers separately and publishes a model only through LocalModelStore after the complete file has arrived.

## Implemented on main

- App-private storage with bounded model count and per-file size policy.
- SAF/content-URI import through a stream; the store closes the stream after import.
- Temporary .part file, streamed SHA-256 calculation, fsync, GGUF magic/version validation, and same-directory final rename.
- Optional publisher SHA-256 verification; a locally computed hash detects later corruption but does not authenticate an untrusted first download.
- Manifest metadata: model ID, source marker or HTTPS source, revision, file, format, quantization, byte size, license, publisher hash, computed hash, runtime compatibility, import time.
- Model list, lookup, integrity verification, and deletion.
- Unsafe identifiers, manifest filenames, non-HTTPS remote sources, malformed GGUF headers, size overrun, duplicate IDs, and checksum mismatch are rejected.

## Proposed in the resumable-downloader PR

- HTTPS-only downloads from the explicit Hugging Face host allowlist, with manual redirect handling, a five-hop limit, and no credential forwarding.
- Range plus If-Range/ETag resume; transfers without a stable ETag restart rather than risk joining different model revisions.
- Private .part staging and bounded metadata sidecar; partial files never enter the selectable model manifest.
- Declared content-length, maximum model size, and free-space checks sized for both staging and the atomic copy into the model store.
- Coroutine cancellation checks, progress callbacks, fsync, recovery of a fully downloaded staging file, and final GGUF/checksum validation through the existing store.
- Unit coverage for normal download, ETag resume after cancellation and simulated socket interruption, untrusted redirect rejection, publisher checksum mismatch, and storage-reserve rejection.

The proposed downloader intentionally rejects unknown-length responses and non-allowlisted redirect hosts. If a model host changes its CDN topology, update the explicit allowlist only after security review. Network failures preserve resumable partial data; a file becomes selectable only after LocalModelStore.importGguf validates and publishes it.

## Not yet implemented

- Embedded llama.cpp JNI runtime or model load/unload.
- Model catalog UI, model selection, benchmark display, and inference wiring.
- A process-death recovery test for a complete staged file and physical Android storage-exhaustion validation remain required before Phase 1 can be considered complete.
- Airplane-mode/no-network audit, API-21 device profiling, and end-to-end playable GameSpec tests.

The merged storage PR and proposed downloader are only Phase 1 foundations for issue #670. Do not mark issue #670 complete or production-ready from these changes alone.
