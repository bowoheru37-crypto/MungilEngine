# Read-only cross-engine project analysis

## Ownership and integration boundary

This module adds a bounded, read-only metadata report for project files already parsed by the canonical Asset Workshop ZIP pipeline. It consumes the existing `ZipAssetFile[]` contract and reuses `sanitizeAssetPath`. It does not add a second ZIP parser, importer/converter, asset registry, project writer, renderer, provider router or runtime.

The existing `src/engine/projectImporters.ts` remains the sole owner of external project conversion into Mungil project documents. This analyzer is complementary: it reports source metadata and dependencies without creating or mutating a target project. It must not become a parallel conversion pipeline.

The existing `src/engine/iso9660Inspector.ts` remains the sole ISO-9660 parser/inspector. This module intentionally contains no ISO parser or extraction implementation. Any future UI must call that canonical inspector and then route explicitly selected supported files through existing Asset Workshop/ZIP and asset registry paths.

The current Asset Workshop UI has not yet been wired to this analyzer API; do not describe project analysis as user-available until UI integration and browser acceptance are complete.

## Supported project descriptors

| Engine | Detection | Metadata inspected | Deliberately opaque |
|---|---|---|---|
| Godot | `project.godot` | project name/version feature hint, main scene, `.tscn/.tres` `res://` dependencies, scene and asset inventory | GDScript execution, import cache semantics and arbitrary resource deserialization |
| Unity | `ProjectSettings/ProjectVersion.txt` | editor version, `Assets/` inventory, build-scene paths, `.meta` GUID references when metadata is present | Unity binary assets, serialized object deserialization, package installation and editor execution |
| Unreal | `.uproject` | project name, engine association, module declarations, `.umap` scene inventory and asset counts | `.uasset`, `.umap`, `.pak`, `.ucas`, `.utoc` binary package decoding or Blueprint execution |

Project descriptor parsing is bounded to 1 MiB, other scanned text files to 512 KiB, aggregate scanned text to 4 MiB, references to 1,024, and project files to 256. Analysis is local and read-only. Source scripts, shaders and plugins are inventory-only. Dependency mappings are proposals marked suggested-only; the user must review target paths and scene identity before any separate import/write workflow is implemented.

The report records file paths, sizes, detected engine/version confidence, scenes, dependency edges, missing references, unsupported assets and descriptor SHA-256 when Web Crypto is available. It does not infer missing game logic or modify user-authored prompt, scene, level, map, transform, animation, input, physics, lighting, UI or gameplay settings.

## User-controlled mapping

The analyzer suggests canonical target classes (scene, model, texture, audio, font, data, opaque or manual review) but performs no import mapping automatically. A future reversible importer must reuse `projectImporters.ts` and the canonical Asset Registry, show a per-file conflict/loss report, preserve original source bytes and metadata, and require explicit confirmation before changing a destination project.

## Security and resource profile

- Reuse ZIP path canonicalization, duplicate detection, archive entry caps, decompression-ratio caps and CRC checks.
- No network resolution, script execution, plugin invocation, shader compilation or arbitrary deserialization.
- Text reads, references, project file count and total bytes are capped.
- No writes to the source project or canonical asset store occur during analysis.
- These checks are not malware scanning and do not certify trustworthiness of imported binaries.

## Verification

Automated tests cover minimal Godot, Unity and Unreal project layouts; source-preserving mapping proposals; unsafe and duplicate paths; and excessive project entries.

Required before release: exact-head Web/TypeScript CI, current Asset Workshop UI integration, browser/WebView acceptance, import-conflict/rollback tests, Android memory profiling and physical-device validation. This module is not production-accepted by unit tests alone.

## Official references

- Godot project organization: https://docs.godotengine.org/en/stable/tutorials/best_practices/project_organization.html
- Godot asset import process: https://docs.godotengine.org/en/stable/tutorials/assets_pipeline/import_process.html
- Unity project directories and package manifest: https://docs.unity.com/en-us/engine/7000.0/manual/get-started/project-configuration/default-directories
- Unreal project descriptor and Content organization: https://dev.epicgames.com/documentation/en-us/unreal-engine/working-with-projects-and-templates-in-unreal-engine
- OWASP archive extraction and path traversal: https://cheatsheetseries.owasp.org/cheatsheets/Path_Traversal_Prevention_Cheat_Sheet.html
