# Unified Asset I/O Production Contract

Status: implementation contract and acceptance plan. This document does not claim that every adapter or platform integration is already implemented.

## 1. One canonical asset lifecycle

All asset operations must use the existing Asset Registry, existing resource lifecycle, and existing engine import/export adapters. Do not introduce a second registry, project database, scene graph, renderer, compiler, or bytecode format.

```text
Source (local / URL / provider / project archive)
  -> Intake + identity + provenance
  -> Bounded byte stream / temporary staging
  -> Signature + metadata + policy validation
  -> Format adapter + compatibility report
  -> Canonical Asset Registry
  -> Preview / edit / bind / runtime resource
  -> Export plan + validation + deterministic package
  -> Download / local save / authorized remote storage
```

Every transition is explicit, cancellable where possible, observable, and recoverable. Failed validation must not mutate the active scene, project settings, gameplay state, or registered asset version.

## 2. Shared asset identity and metadata

An asset record must preserve:
- Stable asset ID independent of display name or path; normalized project-relative path and collision policy.
- Content SHA-256, byte size, detected media type, declared extension, format/version, and validation report.
- Source URI/provider (when applicable), original filename, import timestamp, license/attribution, provenance, and user confirmation state.
- Dimensions, duration, frame rate, color space/alpha, audio sample rate/channels, mesh/vertex/index/triangle counts, material/texture counts, skeleton/clip metadata, and bounds when applicable.
- Dependency edges, referenced sidecars, target platform constraints, estimated decoded/GPU memory, compression profile, and lifecycle ownership.
- Importer/exporter version, conversion settings, warnings, fidelity/loss report, and reproducibility seed where procedural generation applies.

Hash equality may deduplicate immutable bytes, but must not silently merge different paths, licenses, metadata, or project ownership.

## 3. Upload, intake, and download

### Local intake
- Support single and multi-file selection, drag/drop, folder intake where the host allows it, and bounded ZIP/project-archive intake.
- Validate actual signatures and parsed structure, not filename/MIME alone.
- Stream or stage large files; enforce archive, per-file, total-expanded, entry-count, ratio, decoded-pixel, duration, and memory budgets before expensive decoding.
- Detect duplicate paths, case-fold collisions, traversal, symlinks, device names, malformed records, and dependency escapes.
- Report accepted, rejected, skipped, duplicate, and converted files individually. Partial success must be explicit and retryable.
- Before reading selected browser files into `ArrayBuffer`, preflight the complete selection count and aggregate compressed/direct byte size. A rejected selection must not allocate or partially import bytes.
- Apply a conservative Android WebView profile even when `navigator.deviceMemory` is not exposed: 16 MiB maximum ZIP input, 8 MiB maximum single expanded asset, 128 ZIP entries, and 24 MiB aggregate input/expanded batch budget. These are intake safety ceilings, not a claim that every device can decode or preview an asset of that size.
- The existing staging owner must account for aggregate expanded bytes across direct files and every ZIP in the batch. Pass the remaining byte allowance into ZIP central-directory preflight so over-budget archives are rejected before decompression; preserve atomic registry commit and the existing hard ZIP/parser limits.

### Remote upload
- Remote upload is a provider adapter, not a browser-to-secret-bearing-storage shortcut.
- Use short-lived scoped upload authorization, resumable/chunked transfer, checksum verification, idempotency keys, cancellation, bounded retries, quota checks, and explicit progress.
- Credentials and signing secrets remain server-side. CORS is not authorization.
- A successful upload is reported only after the server confirms object identity, size, and checksum. Local registration and remote persistence are separate states.
- Offline mode queues metadata and eligible bytes locally; it must expose pending/sync-conflict/failed states and never claim remote persistence while offline.

### Download
- Support individual original bytes, selected assets, validated project packages, and generated exports.
- Verify size and checksum; sanitize suggested filenames; use streaming or bounded temporary files for large assets.
- Remote downloads require authorized, expiring URLs or authenticated proxy streams. Never expose provider credentials.
- Interrupted transfers must be resumable only where the provider supports safe range/checksum semantics. Never concatenate unverified partial bytes.

## 4. Preview and editing policy

Preview is read-only and isolated from the authoritative project until the user explicitly applies or imports the result. Preview resources must be disposed on selection change, panel close, context loss, cancellation, and failure.

| Type | Required preview behavior | Safety and current boundary |
|---|---|---|
| PNG/JPEG/WebP/AVIF | Image, dimensions, alpha and color metadata | Decode budget and pixel ceiling |
| GIF | Lazy multi-frame decode/compositing, frame count/delay/loop, disposal 2/3, Asset Workshop Play/Pause/Step/Restart and reduced-motion option | Bound input bytes, frame count, cumulative pixels, sub-blocks, compressed data, canvas and disposal snapshots; decode frames on demand and reuse RGBA storage |
| SVG | Sanitized vector preview | Reject scripts, event handlers, foreignObject, external URLs and unsafe CSS |
| GLB 2.0 | Scene, camera, mesh, material, texture, skin, animation and bounds inspection | Structural preflight, embedded-resource policy, GPU budget |
| glTF JSON | Preview only when all required resources are resolved inside a validated package | Sidecar graph must be path-contained and complete; no arbitrary network fetch |
| OBJ/MTL | Static geometry and supported material preview | Resolve only safe package-local MTL/texture references; report unsupported features |
| FBX | Dedicated parser/adapter and compatibility report before preview | No implicit network texture loads; bounded parse; unsupported features visible |
| WAV/OGG/MP3/M4A | Waveform/metadata and bounded audio playback | Codec support depends on platform; release audio contexts and buffers |
| MP4/WebM | Poster, metadata and bounded playback | Codec capability probe; avoid full-file buffering |
| Scene/map/project | Hierarchy, layers, entities, transforms, camera, lights, physics and dependency report | Preview in isolated staging scene; never execute imported scripts |
| Shader/VFX/scripts | Source/text or graph inspection where supported | Never compile or execute untrusted imports automatically |

A format being recognized or downloadable does not mean it is safely previewable, editable, executable, or losslessly convertible.

## 5. Import and conversion

Each importer must implement a versioned adapter contract:
1. Detect format from bytes and validate its declared version.
2. Enforce limits before allocating or parsing.
3. Parse into an isolated intermediate import document; do not mutate the live scene.
4. Resolve dependencies only inside the selected package or through explicitly authorized provider references.
5. Produce structured diagnostics, warnings, unsupported-feature list, and conversion fidelity report.
6. Map into existing canonical scene/entity/resource contracts; preserve source metadata and stable IDs where possible.
7. Require explicit confirmation for destructive replacement, lossy conversion, script removal, or incompatible project settings.
8. Commit atomically; on failure release staged resources and leave the previous project unchanged.

### Format policy
- GLB/glTF: preserve nodes, transforms, meshes, accessors, indices, materials, textures, cameras, lights, skins, morph targets, and animation channels where supported.
- OBJ/MTL: static mesh path; no invented skeleton or animation support.
- FBX: separate, testable adapter; disclose unsupported rig, animation, material, constraint, and unit features.
- Images and textures: preserve alpha and color-space intent; expose mipmap/compression conversion settings.
- Audio/video: preserve source and metadata; transcode only through explicit jobs with codec capability checks.
- External-engine projects/maps: import dependency graphs and a review-required loss report; never execute scripts or silently claim feature parity.
- Shader/VFX/particle assets: parse/preview only through allowlisted adapters; do not execute imported source.

## 6. Export and project packaging

Exports must be reproducible where the format permits:
- Export selected original assets without modification.
- Export converted assets with an explicit conversion report and settings.
- Export complete project snapshots including scene/map/world data, asset references, scripts as inert source, materials, textures, animation, audio, settings, and dependency manifest.
- Export runtime builds separately from editable source projects; generated binaries are not substitutes for project source.
- Include schema/engine version, manifest, hashes, licenses, provenance, target profile, and compatibility warnings.
- Sort entries deterministically; use stable metadata/timestamps where supported; exclude caches, secrets, credentials, temporary previews, and untracked local files.
- Validate the archive after writing and before offering the download. Re-import the produced package in tests to verify round-trip invariants.
- Never silently drop unsupported data. Fail or emit a review-required loss report according to the chosen export profile.

## 7. Scene, world, simulation, and runtime integration

Import/export adapters must map into existing canonical scene and runtime contracts rather than define parallel systems. Coverage includes:
- Scene hierarchy, entities, components, transforms, layers, maps, tiles, terrain, world chunks, spawn points, cameras, lights, and environment.
- Meshes, vertices, indices, UV sets, normals, tangents, morph targets, textures, materials, shaders and render settings.
- Skeletons, animation clips, keyframes, root motion metadata, state-machine references, and retargeting reports.
- Physics bodies, colliders, joints, constraints, mass, friction, restitution, damping, collision layers, and fixed-step settings.
- Audio sources, buses, effects, spatialization, video and timeline references.
- Input mappings, gameplay configuration, UI layouts, screen/overlay settings, accessibility and platform profiles.
- Network/multiplayer configuration as data only. Secrets, live sessions, provider credentials, and authoritative server state are never embedded in a project archive.

Deterministic simulation state, network authority, and gameplay commands must remain owned by their existing runtime systems. Importing a physics or gameplay descriptor does not itself prove that the runtime implements the feature.

## 8. Platform and resource budgets

- Browser/PWA: feature-detect codecs, WebGL/WebGPU, storage quota and file-system capabilities; support offline local workflows without claiming remote sync.
- Android: preserve API 21 compatibility; use streaming and low-memory profiles, lifecycle-aware cancellation, scoped storage/SAF integration where available, and explicit permission handling.
- Windows/macOS/Linux: use host file dialogs and filesystem adapters with path normalization and atomic writes; do not assume browser APIs are available in native hosts.
- WASM/Mungil: define bounded host I/O capabilities and explicit import/export syscalls/host functions. WASM modules do not receive ambient filesystem or network access.
- Low-memory devices: cap decoded textures, animation frames, mesh complexity, audio buffers, simultaneous previews and concurrent transfers; expose graceful degradation and cleanup.
- Online/multiplayer: transport is authenticated, quota/rate limited, versioned and observable; offline edits require conflict-aware reconciliation.

## 9. Required conformance and regression tests

- Signature spoofing, malformed/truncated files, oversized dimensions, decompression bombs, ZIP traversal, duplicate/case-colliding paths, symlinks and unsafe sidecars.
- GIF frame-count/delay/pixel limits; GLB accessor/buffer bounds; glTF external-resource rejection; OBJ/MTL path containment; FBX parser limits and no-network texture behavior.
- Upload cancellation, chunk retry, idempotency, checksum mismatch, expired authorization, quota exhaustion, partial failure and offline queue recovery.
- Download truncation, resume validation, sanitized filenames and checksum mismatch.
- Preview cleanup on unmount, repeated selection, WebGL context loss, media decode failure and low-memory pressure.
- Import atomicity, dependency resolution, explicit loss reports, stable IDs, rollback and round-trip export/import.
- Scene, physics, animation, material, texture and platform settings preservation tests.
- Browser current/previous supported engines, Android API 21 compatibility, and Windows/macOS/Linux adapter contract tests.
- Performance gates for peak memory, parse time, first preview, transfer throughput, GPU resources and cleanup.
- Security tests prove that imported scripts/shaders are never executed as part of preview/import and that remote credentials never enter client bundles or project archives.

## 10. Delivery gates

Do not mark this system production-ready until the relevant gates pass:
1. Local intake, validation, registry persistence, preview, individual download and deterministic package export.
2. Deterministic project ZIP defaults and exact-byte archive asset persistence/rollback are implemented (#551/#552); complete scene/project round-trip, dependency closure, stable-ID/reference remapping and explicit fidelity/loss reports remain outstanding.
3. glTF sidecar, OBJ/MTL and FBX adapter conformance with explicit fidelity reports.
4. GIF animation preview, frame compositing/disposal, timeline controls and Asset Workshop decoder/timer/canvas cleanup are implemented; native Android/desktop parity, API 21 device lifecycle and low-memory/thermal tests remain.
5. Establish approved Firebase Storage bucket/rules/emulator tests and a reviewed server-side storage adapter, then implement secure resumable upload/download with owner/path authorization, short-lived credentials, quotas, checksums and range-integrity tests.
6. Durable cross-session asset bytes when IndexedDB is unavailable, byte-level conflict resolution and authenticated cross-device project sync; #550 currently covers only same-session retry and selective queue reconciliation.
7. Android API 21 and low-memory device validation; desktop filesystem adapters; browser matrix.
8. Security, performance, recovery and release acceptance with reproducible CI evidence.

Current implementation must be described accurately in the feature inventory. This contract is a roadmap and test oracle, not evidence that unfinished adapters or services exist.


## 11. Current implementation evidence — 20 December 2026

The current `main` implementation has a bounded web Asset Workshop foundation. The following are implemented and have focused regression coverage; they do not imply completion of every format adapter or production file-service workflow.

### Implemented and tested

- **Portable intake:** `assetIntake.ts` validates path segments and filenames with Unicode NFC normalization, case-insensitive portable keys, Windows reserved-name/metacharacter rejection, and bounded filename/path lengths. Duplicate identities are detected before staging.
- **Media validation:** recognized formats are checked against content signatures rather than extension alone. GIF intake enforces 4096 maximum dimensions, 4,194,304 logical-screen/cumulative frame pixels and 120 frames. The shared `parseGifStructure` owner validates GCE/descriptor/LZW structure and bounded sub-block/compressed data; `createGifFrameDecoder` lazily decodes and composites each requested frame with disposal 2/3, frame delay/loop metadata, a reused RGBA canvas and a 4 MiB disposal-3 snapshot ceiling. `inspectAndDecodeGifBytes` remains a first-frame compatibility wrapper. Asset Workshop supplies Play/Pause/Step/Restart, timing/loop status and reduced-motion controls, and cancels timers/releases decoder/canvas storage on asset change or panel deactivation.
- **BMP structural preflight:** the existing intake classifier verifies the declared file size, DIB bounds, pixel offset, planes, supported bit depths/compression, palette and bitfield-mask space, aligned row storage and complete pixel-array bounds before accepting BMP. Unsupported RLE/JPEG/PNG BMP compression remains rejected. PR #538 added malformed/truncated BMP regression cases; its exact-head Node 22/24/26, CodeQL language jobs, Dependency Review and Cloud Run image smoke passed. Android API 21/build/instrumentation jobs were skipped by workflow scope, so this change does not establish Android device acceptance.
- **Batch safety:** `stageWorkshopAssetBatch` performs quota/expansion prechecks, deduplicates identical content, detects normalized path collisions, validates archive entries and preserves the prior registry on rejected or failed atomic commits. User-facing imports use reject-on-collision behavior; replacement must remain an explicit caller choice.
- **glTF 2.0 companion resolution:** the existing `resolveGltfWithCompanions` owner resolves external buffers and raster image files relative to the package path only. It rejects remote/data/scheme URLs where not already embedded, root escapes, encoded separators, query/fragment/control characters, missing companions, incorrect declared buffer lengths, unsupported image signatures and declared MIME/signature mismatches. Validated resources are embedded into the staged glTF as data URIs so preview does not fetch arbitrary external URLs.
- **OBJ/MTL intake:** companion references are checked against package-relative paths; missing MTL files or referenced textures are reported rather than silently guessed from basenames or fetched over the network.
- **Preview boundary:** the staged self-contained glTF document is the input for the existing preview loader. File recognition by itself is not proof of geometry/material fidelity or support for an extension-specific transcoder.
- **Project archive asset commit:** PR #551 connects `importedArchiveAssets` to the canonical AssetRegistry. Imported ZIP bytes are rechecked for sanitized path, category/MIME, size and CRC32; existing path collisions are rejected unless path/category/MIME/size/bytes are exactly identical (idempotent re-import). New entries are saved with reject-on-collision, read back byte-for-byte, and rolled back if verification or project-document persistence fails. The project document is applied only after the asset transaction succeeds.
- **Deterministic project archive export:** PR #552 uses the project's stable `updatedAt`/`createdAt` as the default manifest timestamp (fixed epoch fallback), sorts skipped-asset manifest records before applying the 64-entry cap, and preserves stable document revision timestamps during validation. ZIP entries retain deterministic ordering/timestamps. Regression coverage compares complete archive bytes across reordered input assets/skipped records and verifies project timestamps survive validation.
- **Remote archive transport implemented; production acceptance remains open:** the repository now contains `storage.rules`, Firebase Storage emulator configuration/tests in `src/engine/firebaseRules.test.ts`, and `src/engine/firebaseProjectArchive.ts`. The current client transport uses verified-account UID scoping, content-addressed immutable archive paths, resumable upload, cancellation/progress, SHA-256 verification before upload and after download/read-back, bounded archive size, Firestore revision transactions, and owner-scoped list/get/download. Emulator tests cover owner/anonymous/unverified/cross-account denial, immutable objects, MIME/metadata constraints, resumable archive upload/download, checksum verification, idempotent same-hash reuse and stale-revision conflict. These are source/emulator results, not proof of production bucket/rules deployment, real-account cross-device restore, billing/quota/CORS acceptance, or server-side object-store availability. Do not describe the feature as absent, and do not describe production cloud sync as accepted.
- **Offline fallback boundary:** the canonical AssetRegistry stores bytes in IndexedDB. PR #550 adds selective acknowledgement: only assets whose bytes were committed are removed from the metadata queue; other in-memory fallback bytes remain available for a same-session **Retry local persistence** action. Retry checks existing bytes and uses reject-on-collision, never silently overwriting a different asset. The localStorage queue remains metadata-only; if IndexedDB is unavailable and the browser session ends, session-only bytes cannot be recovered. This is not durable cross-session storage or a remote-transfer queue.

Focused tests currently cover malformed/truncated and over-budget assets, BMP structural and pixel-array bounds, MP4/WebM container signatures, Unicode NFC/case-fold aliases, Windows reserved names, multi-entry path collisions, archive expansion budgets, rollback, strict package-relative glTF/OBJ/MTL resolution, exact buffer-length preservation, image MIME/signature agreement and KTX2-not-by-extension behavior.

### Explicitly not claimed

- KTX2/Basis transcoding, Draco/Meshopt or arbitrary glTF extension support.
- Full FBX parsing, Blender/Maya project parsing, complete OBJ/MTL material semantics or animation import fidelity.
- Native Android/desktop GIF timeline integration and physical API 21/low-memory lifecycle acceptance remain unverified. Full audiovisual editing/authoring is not implemented.
- Remote resumable upload/download, cross-device offline reconciliation or end-to-end cloud project round trips.
- Native Android/desktop file adapters and API 21 device acceptance.
- Complete production acceptance of the full Asset I/O workstream.

The canonical implementation remains in `assetIntake.ts`, `assetStaging.ts`, the existing AssetRegistry and the current game-level staging adapters. Do not add a second glTF package resolver, path registry or staging transaction owner. Update this evidence only when code and exact-head tests demonstrate a changed capability.

### BMP preview decoder update — 21 December 2026

PR #561 is merged to `main` as `0eb23d3dee3d8852586854b43e46ab48791d45dc`. The existing `mediaFormatDecoders.ts` BMP decoder now supports bounded 16-bit and 32-bit `BI_BITFIELDS` using validated contiguous, non-overlapping channel masks and correct channel scaling. It reads optional alpha masks from supported V3/V4/V5 headers and treats the fourth byte of 32-bit `BI_RGB` as reserved/opaque unless an explicit alpha mask is present. Existing 24-bit `BI_RGB` behavior is retained; malformed bitfield layouts fail closed. Regression coverage includes RGB565, explicit 32-bit alpha, reserved `BI_RGB` alpha and overlapping masks.

Exact PR-head Web CI passed Node 22/24/26, dependency review, JavaScript/TypeScript and C/C++/Python/Actions CodeQL, repository security checks, production web build, multi-platform failover smoke and Cloud Run container build/start/health/frontend smoke. Android scope classification passed; Android build, instrumentation and API 21 jobs were skipped because this was a web media decoder change. This merge therefore adds no Android API 21 or physical-device acceptance evidence.


## Private project archive authorization foundation — 23 December 2026

The current security foundation adds checked-in Firebase emulator configuration and owner-only rules for the future private My Games archive path:

- Firestore project metadata is scoped to users/{uid}/projects/{projectId} and requires a verified Firebase account whose UID matches the path.
- Project metadata has an exact field allowlist, bounded title/schema/archive/asset counts, SHA-256 archive identity, immutable owner/project identity, and a strictly monotonic revision (existing.revision + 1).
- Storage archive objects use content-addressed paths under users/{uid}/projects/{projectId}/archives/{sha256}. Archive writes are create-only, capped at 64 MiB, require application/zip, and require exact owner/project/hash custom metadata. Updates are denied.
- Individual project asset objects use the parallel /assets/{sha256} path, are capped at 24 MiB, require a MIME allowlist and the same exact metadata, and are also immutable.
- Unverified, anonymous, cross-account and unrecognized paths are denied by default.
- src/engine/firebaseRules.test.ts runs against the Firestore and Storage emulators and covers owner-only reads/writes, cross-account denial, revision checks, immutable object behavior, MIME policy and forged metadata rejection. The Web CI workflow runs this suite on Node 24 with Java 25.

**Transport progress:** the follow-up client transport now uses Firebase Storage resumable uploads, content-addressed immutable archive paths, SHA-256 verification before upload and after remote read-back, verified-account UID scoping, Firestore metadata listing, and optimistic revision transactions. The emulator integration suite exercises upload, list, download, checksum verification, idempotent same-hash reuse and stale-revision conflict rejection. The Firebase client wrapper exposes verified-account subscription and a current-user transport factory.

**Boundary:** this is still not a completed My Games cloud feature. The Library UI does not yet expose backup/restore, the local project index is not synchronized, remote archives are not yet restored through the existing importer/atomic registry commit, production rules have not been deployed, and the production bucket has not been verified. Cross-device recovery remains blocked until those UI/importer/offline-recovery and production acceptance steps pass. Do not use the shared Base44 personal access token as a substitute for per-user project authorization.


## My Games private cloud backup UI — 23 December 2026

The My Games panel now has a private cloud backup section for verified Firebase accounts. Saved local projects can create/update a private archive; remote archive records can be refreshed and restored. Backup reuses the canonical project ZIP exporter, requires the full Asset Vault bundle, rejects skipped assets and archives over 64 MiB, then uses the resumable SHA-verified transport. Project documents now serialize validated per-project live gameplay slot bindings (2D sprite, 3D model/texture, UI/VFX and audio slots) into the archive and include them in the project checksum. Binding changes are snapshotted to the active local project, opening a project restores its bindings, and archive restore validates asset bytes and compatibility before applying the binding map. Restore downloads and verifies the archive, validates its manifest/CRCs/project schema through the existing importer, checks project ID/asset count against Firestore metadata, commits archive assets, restores the saved binding map, and then commits the local project document/index.

The UI uses Firestore revision numbers and surfaces stale-revision conflicts rather than silently overwriting remote state. Transfer progress and cancellation are exposed for archive creation and resumable upload; restore is cancelled before import/commit if the user cancels after the download completes.

**Known scope limitation:** the current AssetRegistry is still a user-wide Vault. The project document now records which assets are bound to gameplay slots, but does not yet track every unbound asset referenced by arbitrary scene nodes or procedural subgraphs. The backup therefore includes the full current Vault bundle, not only assets referenced by the selected project. The UI makes this explicit. A fully project-scoped asset manifest and incremental deduplicated transfer remain future work.

**Production acceptance still required:** the Firebase rules are not deployed by this change, and the production bucket has not been verified. A signed-in real-account browser test, multi-device restore, quota/billing/CORS checks, local asset-path conflict recovery and offline recovery are still required before marking My Games cloud sync complete.
