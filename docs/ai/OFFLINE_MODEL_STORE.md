# Offline GGUF model store foundation

**Status:** Phase 1 storage foundation; not a complete offline inference feature.

LocalModelStore persists user-imported GGUF files under an app-private directory and maintains a versioned JSON manifest. AndroidLocalModelStore is the Storage Access Framework bridge and uses Context.noBackupFilesDir/models so model weights are not included in Android backup payloads.

## Implemented

- App-private storage with bounded model count and per-file size policy.
- SAF/content-URI import through a stream; the store closes the stream after import.
- Temporary .part file, streamed SHA-256 calculation, fsync, GGUF magic/version validation, and same-directory final rename.
- Optional publisher SHA-256 verification; a locally computed hash detects later corruption but does not authenticate an untrusted first download.
- Manifest metadata: model ID, source marker or HTTPS source, revision, file, format, quantization, byte size, license, publisher hash, computed hash, runtime compatibility, import time.
- Model list, lookup, integrity verification, and deletion.
- Unsafe identifiers, manifest filenames, non-HTTPS remote sources, malformed GGUF headers, size overrun, duplicate IDs, and checksum mismatch are rejected.

## Not yet implemented

- HTTPS model downloader, redirect allowlisting, resumable Range requests, cancellation/recovery for network transfers.
- Embedded llama.cpp JNI runtime or model load/unload.
- Model catalog UI, download progress, benchmark display, and inference wiring.
- Airplane-mode/no-network audit, API-21 device profiling, and end-to-end playable GameSpec tests.

This PR is only the storage/import foundation for issue #670. Do not mark issue #670 complete or production-ready from this change alone.
