# Cross-engine project and optical-media analysis

## Current implementation boundary

This is a read-only extension of Asset Workshop. It consumes entries returned by the existing ZIP parser and does not add a second archive parser, extraction directory, asset registry, project writer, renderer or runtime. Original paths and bytes remain unchanged. Suggested MungilEngine targets are metadata only and are never written into the source project.

## Supported project descriptors

| Engine | Detection | Metadata inspected | Deliberately opaque |
|---|---|---|---|
| Godot | project.godot | project name/version feature hint, main scene, .tscn/.tres res:// dependencies, scene and asset inventory | GDScript execution, import cache semantics and arbitrary resource deserialization |
| Unity | ProjectSettings/ProjectVersion.txt | editor version, Assets/ inventory, build-scene paths, .meta GUID references when metadata is present | Unity binary assets, serialized object deserialization, package installation and editor execution |
| Unreal | .uproject | project name, engine association, module declarations, .umap scene inventory and asset counts | .uasset, .umap, .pak, .ucas, .utoc binary package decoding or Blueprint execution |

Project descriptor parsing is bounded to 1 MiB, other scanned text files to 512 KiB, aggregate scanned text to 4 MiB, and references to 1,024. Analysis is local and read-only. Source scripts, shaders and plugins are inventory-only. Dependency mappings are proposals marked suggested-only; the user must review target paths and scene identity before any separate import/write workflow is implemented.

The report records file paths, sizes, detected engine/version confidence, scenes, dependency edges, missing references, unsupported assets and descriptor SHA-256 when Web Crypto is available. It does not infer missing game logic or modify user-authored prompt, scene, level, map, transform, animation, input, physics, lighting, UI or gameplay settings.

## ISO-9660 / console-disc inspection

The ISO inspector reads ECMA-119 volume descriptors and walks a bounded directory tree using Blob.slice; it does not load the whole disc image into RAM. It validates CD001, descriptor-set termination, both-endian numeric fields, 2,048-byte logical blocks, directory record lengths and every extent against the declared volume and image size. Directory depth/count and total directory bytes are capped.

By default this implementation reports volume metadata and file extents only. After explicit ownership/authorization confirmation, the user may select ordinary single-extent files for local ZIP export (maximum 256 files, 24 MiB/file and 64 MiB total). This is file-level extraction only; it does not create a reconstructed ISO, run an emulator, execute binaries, resolve encryption keys, bypass DRM/copy protection, extract firmware, or rebuild proprietary protected console ROMs. Joliet/Rock Ridge extensions, UDF, multi-extent file assembly, console-specific containers and protected formats are not decoded. Unsupported content stays opaque and is identified as such.

## User-controlled mapping and export

Asset Workshop provides single-asset download and deterministic selected-asset ZIP export. The project analyzer suggests canonical target classes (scene, model, texture, audio, font, data, opaque or manual review) but performs no import mapping automatically. A future reversible importer must show a per-file conflict plan, preserve original source bytes and metadata, and require explicit confirmation before changing a destination project.

## Security and resource profile

- Reuse ZIP path canonicalization, duplicate detection, archive entry caps, decompression-ratio caps and CRC checks.
- No network resolution, script execution, plugin invocation, shader compilation or arbitrary deserialization.
- Text reads, references, ISO descriptors, directory recursion and total directory allocations are capped.
- ISO file payloads are not copied or hashed; only offsets and declared sizes are reported.
- A malformed ISO aborts analysis without replacing the current asset list or original file.
- These checks are not malware scanning and do not certify trustworthiness of imported binaries.

## Verification

Automated tests cover minimal Godot, Unity and Unreal project layouts; source-preserving mapping proposals; unsafe and duplicate paths; excessive project entries; a minimal ISO-9660 image; invalid volume descriptors; endian mismatch and out-of-range extents. Exact-head CI, browser/WebView acceptance and Android memory profiling remain required before release.

## Official references

- ECMA-119 (ISO 9660): https://ecma-international.org/publications-and-standards/standards/ecma-119/
- Godot project organization: https://docs.godotengine.org/en/stable/tutorials/best_practices/project_organization.html
- Godot asset import process: https://docs.godotengine.org/en/stable/tutorials/assets_pipeline/import_process.html
- Unity project directories and package manifest: https://docs.unity.com/en-us/engine/7000.0/manual/get-started/project-configuration/default-directories
- Unreal project descriptor and Content organization: https://dev.epicgames.com/documentation/en-us/unreal-engine/working-with-projects-and-templates-in-unreal-engine
- OWASP archive extraction and path traversal: https://cheatsheetseries.owasp.org/cheatsheets/Path_Traversal_Prevention_Cheat_Sheet.html


Operational note: the current ISO file picker accepts a single local .iso file. Raw BIN/CUE pairs, multisession layouts, optical audio tracks and console-specific disc containers are intentionally not inferred or combined.
