# Repository Cleanup — 2026-12-06

## Current mainline

- Mainline cleanup and Android recovery are committed through `d218b9d70bbd447c2b2ba86d5dc8920f378e121a`.
- Recursive tree: **509 entries**, **12,450,875 tracked blob bytes**.
- Original main tree: **2,015 entries**, **167,559,332 tracked blob bytes**.
- Active tree reduction: **155,108,457 bytes (92.57%)**.
- GitHub repository storage still reports about **180,392 KB** because history was intentionally preserved; deleting files from the current tree does not remove historical Git objects.

## Backup and Git policy

- All **82 original branch refs**, including `main`, received matching backup refs under `backup/pre-cleanup/`.
- The backup set contains **83 refs** because it also includes a backup of the pre-existing `backup/pre-v7-main` branch.
- Original branch tip SHAs were preserved. No squash, rebase, force-push, or history rewrite was performed.
- All **13 open PRs (#71–#84)** were closed without merging. There are currently **0 open PRs**.
- Original non-main branches have **not** been deleted. The GitHub integration available for this session can create and update refs but does not expose a branch/ref deletion operation. The original branches and backup branches remain until the user runs the documented local deletion procedure after exporting a bundle or converting backup refs to tags.

## Mainline cleanup

Removed from active `main`:
- `archive-import/` and `Compressedfile.zip`.
- Five archive extraction/manifest validation scripts and their standalone tests, now orphaned from the active source tree.
- The unused `studio-pwa/` shell.
- Three root-level Atelier JSON artifacts that were unused or duplicated.
- The unreferenced 17.3 MB `public/assets/aistudio/studio__1__702a816d.html` export.

The original archive and removed files remain recoverable from `backup/pre-cleanup/main`. The archive was not individually reviewed file-by-file for licensing or provenance before retirement; this limitation is intentional and recorded rather than presented as a completed provenance audit.

The asset pipeline no longer points at the deleted archive directory by default. The committed optimized asset pack remains in `public/assets/optimized/`; its manifest verification passed in Android CI.

## Android restoration and regression fixes

The main branch contained an incomplete Android module. A targeted restoration copied the Android app subtree from the already CI-tested `recovery/run107-restore-android-module` branch without merging its PR. Newer mainline generation-context files were preserved.

The restoration added the Android manifest, activity, UI, resources, engine modules and tests. Follow-up fixes:
- Reordered bilingual hair inference so `kuncir dua` resolves to twin tails rather than a generic ponytail.
- Added the selected art-style and camera-perspective labels to descriptive prompts.
- Corrected provider seed conversion and stale test contracts.
- Replaced a reference to the missing `GenerationContextControls` composable with the existing automatic-default context behavior.
- Confirmed `MainViewModel` has a single `onCleared()` override.

Latest Android CI run: [47559135476](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/47559135476).
At the time of this report:
- Optimized asset manifest verification: passed.
- JVM unit tests: **268 passed**.
- Debug APK assembly: passed.
- Optimized Release APK assembly: still running; no Release success is claimed yet.

## Remaining architectural duplication

The Android source tree has 19 files in `ai.mungil.engine` and 55 in `com.example.engine`. Twelve basenames exist in both packages:
`AgentSkills`, `AiMcpAgent`, `ArtStyles`, `BytecodeVm`, `DeviceProfiler`, `EngineModels`, `GameSimulation`, `Generators`, `GitHubConnectors`, `SceneHierarchy`, `SoundEngine`, and `StorageRepository`.

These are **not byte-identical**. Their public functions and model fields overlap but differ; for example, the `com.example` bytecode VM has an additional verifier, and its engine models contain generation-context types absent from the `ai` model set. Removing either package wholesale would break call sites or discard behavior. The architecture documentation identifies `ai.mungil.engine` as the canonical direction, with `com.example.engine` requiring staged adapter migration. No unsafe mass deletion was performed.

No exact duplicate Kotlin/TypeScript/C source blobs were found in the current tree. Identical icon/image resource paths are retained where they serve separate platform resource contracts.

## Not yet completed

- Delete all non-main branch refs. Backups are in place, but the deletion operation is not available through the connected GitHub interface.
- Convert the two Android package families into one canonical implementation through API adapters and parity tests.
- Complete semantic dead-code and duplicate-constructor analysis across all TypeScript, Kotlin and C files.
- Run Web/TypeScript tests, type-check, production build, and security/static-analysis scripts. No Web CI workflow currently exists.
- Run portable-core GCC/Clang sanitizer tests after any C changes.
- Complete physical-device profiling; no performance gain is claimed without measurements.

## Safe branch-retirement procedure

Use a local mirror, create a bundle, convert each non-main branch tip into a tag, push tags, then delete remote branches other than `main`. This preserves branch-tip commits without keeping backup branches. Verify the bundle and pushed tags before deleting refs.
