# Cross-engine project and optical-media analysis

## Integration boundary

This module is a read-only extension of the existing Asset Workshop ZIP pipeline. It consumes the canonical `ZipAssetFile[]` output from `parseZipArchive` and reuses the existing `sanitizeAssetPath` and `crc32` helpers. It does not introduce another archive parser, asset registry, project writer, renderer, provider router or runtime.

The source module and tests are the first integration slice. The current Asset Workshop UI has not yet been wired to these APIs; do not describe project analysis or ISO inspection as user-available until that UI integration and its browser acceptance tests are merged.

## Supported project descriptors

| Engine | Detection | Metadata inspected | Deliberately opaque |
|---|---|---|---|
| Godot | `project.godot` | project name/version feature hint, main scene, `.tscn/.tres` `res://` dependencies, scene and asset inventory | GDScript execution, import cache semantics and arbitrary resource deserialization |
| Unity | `ProjectSettings/ProjectVersion.txt` | editor version, `Assets/` inventory, build-scene paths, `.meta` GUID references when metadata is present | Unity binary assets, serialized object deserialization, package installation and editor execution |
| Unreal | `.uproject` | project name, engine association, module declarations, `.umap` scene inventory and asset counts | `.uasset`, `.umap`, `.pak`, `.ucas`, `.utoc` binary package decoding or Blueprint execution |

Project descriptor parsing is bounded to 1 MiB, other scanned text files to 512 KiB, aggregate scanned text to 4 MiB, references to 1,024, and project files to 256. Analysis is local and read-only. Source scripts, shaders and plugins are inventory-only. Dependency mappings are proposals marked suggested-only; the user must review target paths and scene identity before any separate import/write workflow is implemented.

The report records file paths, sizes, detected engine/version confidence, scenes, dependency edges, missing references, unsupported assets and descriptor SHA-256 when Web Crypto is available. It does not infer missing game logic or modify user-authored prompt, scene, level, map, transform, animation, input, physics, lighting, UI or gameplay settings.

## ISO-9660 / optical-media inspection

The ISO inspector reads ECMA-119 volume descriptors and walks a bounded directory tree using `Blob.slice`; it does not load the whole disc image into RAM. It validates CD001, descriptor-set termination, both-endian numeric fields, 2,048-byte logical blocks, directory record lengths and sector boundaries, and every extent against the declared volume and image size. Directory depth/count and total directory allocations are capped.

The analyzer reports volume metadata and file extents. A separate extraction function accepts only user-selected ordinary, non-multi-extent files, enforces per-file and aggregate limits, supports cancellation, re-parses the supplied image and checks selected extents against the report before copying bytes. Extracted files are returned as in-memory `ZipAssetFile` values for the existing Asset Workshop import path; this PR does not yet wire that action into the UI.

It does not create a reconstructed ISO, run an emulator, execute binaries, resolve encryption keys, bypass DRM/copy protection, extract firmware, or rebuild proprietary protected console ROMs. Joliet/Rock Ridge extensions, UDF, multi-extent file assembly, console-specific containers and protected formats are not decoded. Unsupported content stays opaque and is identified as such.

## User-controlled mapping

The analyzer suggests canonical target classes (scene, model, texture, audio, font, data, opaque or manual review) but performs no import mapping automatically. A future reversible importer must show a per-file conflict plan, preserve original source bytes and metadata, and require explicit confirmation before changing a destination project.

## Security and resource profile

- Reuse ZIP path canonicalization, duplicate detection, archive entry caps, decompression-ratio caps and CRC checks.
- No network resolution, script execution, plugin invocation, shader compilation or arbitrary deserialization.
- Text reads, references, ISO descriptors, directory recursion and total directory allocations are capped.
- Extraction revalidates the ISO and selected extent metadata; no caller-provided report is trusted as the sole extraction authority.
- A malformed ISO aborts analysis without replacing the current asset list or original file.
- These checks are not malware scanning and do not certify trustworthiness of imported binaries.

## Verification

Automated tests cover minimal Godot, Unity and Unreal project layouts; source-preserving mapping proposals; unsafe and duplicate paths; excessive project entries; a minimal ISO-9660 image; invalid volume descriptors; endian mismatch; out-of-range extents; extraction bounds, cancellation and tampered-report rejection.

Required before release: exact-head Web/TypeScript CI, current Asset Workshop UI integration, browser/WebView acceptance, import-conflict/rollback tests, Android memory profiling and physical-device validation. This module is not production-accepted by its unit tests alone.

## Official references

- ECMA-119 (ISO 9660): https://ecma-international.org/publications-and-standards/standards/ecma-119/
- Godot project organization: https://docs.godotengine.org/en/stable/tutorials/best_practices/project_organization.html
- Godot asset import process: https://docs.godotengine.org/en/stable/tutorials/assets_pipeline/import_process.html
- Unity project directories and package manifest: https://docs.unity.com/en-us/engine/7000.0/manual/get-started/project-configuration/default-directories
- Unreal project descriptor and Content organization: https://dev.epicgames.com/documentation/en-us/unreal-engine/working-with-projects-and-templates-in-unreal-engine
- OWASP archive extraction and path traversal: https://cheatsheetseries.owasp.org/cheatsheets/Path_Traversal_Prevention_Cheat_Sheet.html
