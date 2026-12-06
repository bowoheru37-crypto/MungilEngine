# Asset Workshop: ZIP intake, 3D preview and export

## Scope

The Studio tab is a local browser workflow for importing a game-asset ZIP, inspecting the files, previewing embedded GLB models and selecting original asset bytes for export. It reuses the existing glTF preflight/loader and the storage archive guard. It does not introduce a second asset registry or runtime renderer.

## ZIP profile

Accepted: single-disk ZIP with standard EOCD/central-directory records, UTF-8 entry names, STORE (method 0) or raw DEFLATE (method 8), with or without the standard data descriptor. ZIP64, multi-disk, encryption, other methods, malformed extra fields, overlapping local records and unsupported flags are rejected. ZIP64 extra fields are rejected even when legacy size fields are present.

Caller-supplied profiles may only lower these hard defaults; the parser rejects unknown limits and any override that attempts to increase a cap. Raw DEFLATE reads directly from the original archive view and writes sequentially into a pre-sized bounded output buffer to avoid a second compressed-member copy.\n\nDefault browser budgets:

| Limit | Value |
|---|---:|
| Compressed archive | 48 MiB |
| Entries (including directories) | 256 |
| Expanded file | 24 MiB |
| Total expanded bytes | 64 MiB |
| Compression ratio | 120:1 |
| Preview | Existing glTF preflight limit (32 MiB) |

For devices reporting at most 2 GiB navigator.deviceMemory, import limits tighten to 24 MiB archive, 128 entries, 16 MiB per file and 32 MiB expanded bytes.

Every entry is checked before decompression. Path names pass the shared sanitizeAssetPath policy, are normalized to Unicode NFC, and reject Windows reserved device names, trailing dots/spaces, drive/stream separators and reparse-point attributes. The existing validateSafeArchiveEntries is reused for duplicate/case-collision, symlink, encryption, per-file, total-size and compression-ratio checks. Central metadata must agree with the local header. Files are decompressed sequentially, never in parallel, into a buffer no larger than the declared size and configured per-entry cap. CRC-32 and actual expanded length must match before the archive result is returned. Import is atomic from the UI's perspective: a rejected archive leaves the previously loaded asset list unchanged.

The parser intentionally does not extract to a server filesystem. Entries are kept as in-memory bytes and never executed. Script and executable-style extensions are omitted from the selectable asset set. Signature checks are required before treating image/audio extensions as previewable content.

## 3D and media preview

GLB preview and the humanoid generator's auto-rig/retarget import go through strict embedded-resource preflight before GLTFLoader parses bytes. The byte-loading path reuses the existing structural checks and the stricter requireEmbeddedResources mode. Imported humanoid scenes are released through the shared disposeThreeTree helper so texture and ImageBitmap memory is reclaimed as well as geometry/material memory. Buffer and image resources must be embedded; HTTP(S), file, relative-path, active-content and non-allow-listed data URIs are rejected for this byte-based loader. PNG/JPEG/WebP/AVIF images and WAV/OGG/MP3/M4A audio are shown only when their file signatures match the extension. SVG and executable content are not executed or rendered inline.

Renderer budget: low-power WebGL, antialiasing off, no shadows/post-processing/environment maps, device pixel ratio capped at 1.35, no continuous animation loop. Rendering occurs on model load, camera controls and resize. OrbitControls has damping disabled to avoid a persistent animation loop. Cleanup disposes controls, the model subtree, materials, textures, ImageBitmap objects and the WebGL renderer.

## Export

Selected original bytes are packaged into a deterministic STORE-only ZIP. Sorting uses code-point ordering; timestamps are fixed to the DOS epoch; CRC-32 is included in local and central headers. Output size is bounded. The export writes only selected asset paths and content; no source archive metadata or hidden local files are added. Individual selected assets can also be downloaded directly.

## Test coverage

src/game/zipArchive.test.ts covers deterministic STORE round-trip, DEFLATE, data descriptors, traversal and encoded traversal, duplicate case-folded names, encryption, symlinks and special files, unsupported methods, high-ratio payloads, CRC mismatch, truncated headers, central/local name mismatch, ZIP64 and unsafe export paths.

src/game/referencesAndImporters.test.ts also checks strict glTF URI policy: external buffer/image references are warnings for compatibility-only audit mode and hard errors for byte-based preview; allow-listed base64 raster data URIs remain accepted.

## Known limitations

- ZIP64, multi-disk archives, encryption, Deflate64, BZIP2, Zstandard and other non-STORE/DEFLATE codecs are unsupported.
- The previewer handles GLB 2.0 only; standalone .gltf with external sidecars is deliberately not previewed.
- Imported animation clips are inventoried but not played back in this panel. Rig retargeting remains in the existing humanoid pipeline.
- OBJ/FBX/MTL, shaders, VFX, particle graphs and other unknown files can be retained as opaque downloadable assets; they are not parsed or executed.
- Browser import is local-only; backend upload, authenticated remote storage, Android-native ZIP asset intake, physical-device thermal/FPS soak tests, and device-specific memory profiling require separate verification.
- This panel is not a substitute for malware scanning or a sandbox for arbitrary downloaded assets.

## Primary technical references

- [OWASP File Upload Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html)
- [OWASP Path Traversal Prevention Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Path_Traversal_Prevention_Cheat_Sheet.html)
- [OWASP Web Security Testing Guide: malicious file uploads](https://owasp.org/www-project-web-security-testing-guide/latest/4-Web_Application_Security_Testing/10-Business_Logic/09-Upload_of_Malicious_Files)
- [OWASP File Upload guidance — signature checks, allow-lists and resource limits](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html)
- [OWASP Path Traversal guidance — archive extraction and cross-platform path handling](https://cheatsheetseries.owasp.org/cheatsheets/Path_Traversal_Prevention_Cheat_Sheet.html)
- [Khronos glTF 2.0 specification](https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html)
- [Three.js GLTFLoader](https://threejs.org/docs/pages/GLTFLoader.html)
- [Three.js resource disposal — textures and ImageBitmap cleanup](https://threejs.org/manual/pages/how-to-dispose-of-objects.html)
- [Three.js WebGLRenderer](https://threejs.org/docs/pages/WebGLRenderer)
- [MDN DecompressionStream](https://developer.mozilla.org/en-US/docs/Web/API/DecompressionStream/DecompressionStream)
