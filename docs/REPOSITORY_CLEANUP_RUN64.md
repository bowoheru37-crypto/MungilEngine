# Repository Cleanup Audit — RUN64

**Date:** 4 December 2026  
**Target:** `bowoheru37-crypto/MungilEngine`  
**Branch:** `maintenance/repository-cleanup-run64`  
**Base:** `main` at `85877a6f31ace858759b7abcbe352866f915fcc4`

## Scope

This pass reconciles repository status and identifies safe retirement candidates. It does not rewrite Git history, delete active engine code, or remove assets whose ownership or runtime use is uncertain.

## Verified repository facts

- Default branch: `main`; repository is public and write access is available.
- Recursive tree inspection: 3,045 entries; 2,750 paths under `archive-import/` (2,125 blobs and 625 directories).
- Git tree blob sizes under `archive-import/`: 184,471,822 bytes.
- The checked archive manifest declares 2,523 files and 184,147,443 uncompressed bytes. Its per-archive file counts sum to 2,151, not 2,523; the tree and manifest byte totals differ by 324,379 bytes.
- The earlier SHA-256 audit recorded 325 repeated-content groups and 1,171 additional duplicate paths. Identical hashes do not prove identical provenance, role, license, or dependency relationships.
- PR #46 explicitly merged the archive audit and integration contracts, not the archive contents as a whole. Its disposition table still includes reference-only and unreviewed content.
- PRs #49–#52 and #54 are merged. PR #53 remains draft/open. PR #48 remains open.
- The main Android CI run for the PR #54 merge was still in progress at the time of this audit. The PR #54 Android CI and dependency submission themselves passed.

## Cleanup decision

### Safe to remove now

No tracked source, asset, archive, model, APK, or reference path has been proven both fully integrated and free of build/test/documentation dependencies by the evidence currently available. Therefore this pass intentionally removes **zero** such paths.

### Blocked from deletion

- Entire `archive-import/`: per-path classifications are incomplete, manifest/tree integrity does not reconcile, and source snapshots still preserve provenance and unique assets.
- Root-level `Compressedfile.zip`, `18-basemodel.rar`, and `.glb` assets: provenance, license, uniqueness, and active usage are not established by filenames alone.
- Parallel Kotlin package trees (`ai.mungil.engine` and `com.example.engine`): PR #51 explicitly retains the latter for adapters and legacy call sites; migration/deletion requires a separate reference and test audit.
- Research and architecture documents: some are historical provenance; current README links and active migration gates still reference them.

## Required retirement evidence

A path may be deleted only after all of the following are recorded:

1. Exact path, SHA-256, size, source package, provenance and license.
2. One disposition: integrated, superseded, reference-only, rejected, or unreviewed.
3. Canonical replacement path and commit/PR, where applicable.
4. Search of source, tests, build scripts, CI, tooling, docs and external workflow references showing no remaining dependency.
5. Relevant parity/regression tests and release CI passing on the exact candidate head.
6. Unique assets and notices preserved; binary/runtime imports validated.
7. Rollback tag or backup and owner approval for the retirement batch.

## Changes in this pass

- Updated the root README's repository status to reflect merged PRs #49–#52 and #54, current open PRs, and outstanding verification.
- Explicitly documented why wholesale archive and binary deletion is currently unsafe.
- Preserved Git history and all source/asset paths pending the required evidence.

## Next audit work

Reconcile the archive manifest against the complete Git tree; generate a per-path disposition ledger; inspect dependency references across source/build/test/CI/docs; then create small deletion batches on a dedicated branch. Do not delete the full archive tree in one operation.


## Exact manifest reconciliation (RUN64 follow-up)

The manifest was compared using each archive record's `output_dir` plus its entry-relative `path` (not the archive filename). This corrects the earlier shorthand byte comparison.

- Manifest archive records: 25.
- Manifest entry rows and sum of per-archive `files`: 2,151.
- Manifest top-level `total_files`: 2,523 (does not reconcile with the 2,151 entry rows; difference 372).
- Manifest entry bytes: 184,147,443; equal to the declared `total_uncompressed_bytes`.
- Git tree files under `archive-import/`, excluding `MANIFEST.json`: 2,124.
- Missing manifest paths: 27; extra tracked archive paths: 0; duplicate manifest paths: 0.

The 27 absent paths are:
- 19 `.log` files, likely excluded by the repository-wide `*.log` ignore rule.
- 7 nested `.zip` files. The prior extraction notes say nested ZIP inputs were recursively processed and removed; this does not prove every nested archive's content or provenance was preserved.
- 1 nested `.gitignore` at `archive-import/untitled (1)/assets/.aistudio/.gitignore`, with no confirmed explanation.

The absent paths are not treated as deleted legacy files: they are manifest records with missing materializations. Do not remove their manifest entries or rewrite the count until the original source archives or a verified extraction log establishes the correct disposition. The earlier tree byte total of 184,471,822 includes the 445,006-byte manifest itself; the extracted payload bytes are a separate measure.

### Exact missing paths

```text
archive-import/T3D-Engine-itelA70-LowRAM-Release-APK/packages/T3D-Engine-SketchwarePro-V7.0.0-Source.zip
archive-import/aetherfall-itel-a70-optimized/.grok/preview.log
archive-import/aetherfall-itel-a70-optimized/attachments/THE_LIGHT_WITHIN_Album01_Weekly_Demo_Blueprint_v1.zip
archive-import/grok-workspace-1/.grok/preview.log
archive-import/grok-workspace-1/attachments/THE_LIGHT_WITHIN_Album01_Weekly_Demo_Blueprint_v1.zip
archive-import/mungil-ai-game-platform-prototype/mungil-workspace/baseline/mungil-ultimate-agent-kit.zip
archive-import/mungil-engine-run14-final/MUNGIL-Run5/RUN14_ANDROID_BUILD_ATTEMPT.log
archive-import/mungil-engine-run14-final/MUNGIL-Run5/RUN14_BROWSER_BUILD.log
archive-import/mungil-engine-run14-final/MUNGIL-Run5/RUN14_BROWSER_SMOKE.log
archive-import/mungil-engine-run14-final/MUNGIL-Run5/RUN14_RUNTIME_TESTS.log
archive-import/mungil-engine-run14-final/MUNGIL-Run5/RUN14_TSC.log
archive-import/mungil-engine-run14-final/MUNGIL-Run5/RUN14_VALIDATION_LOGS/android-build-blocked.log
archive-import/mungil-engine-run14-final/MUNGIL-Run5/RUN14_VALIDATION_LOGS/android-feature-gate-syntax.log
archive-import/mungil-engine-run14-final/MUNGIL-Run5/RUN14_VALIDATION_LOGS/browser-bundle-build.log
archive-import/mungil-engine-run14-final/MUNGIL-Run5/RUN14_VALIDATION_LOGS/browser-e2e-blocked.log
archive-import/mungil-engine-run14-final/MUNGIL-Run5/RUN14_VALIDATION_LOGS/browser-runtime-smoke.log
archive-import/mungil-engine-run14-final/MUNGIL-Run5/RUN14_VALIDATION_LOGS/runtime-tests.log
archive-import/mungil-engine-run14-final/MUNGIL-Run5/RUN14_VALIDATION_LOGS/runtime-typecheck.log
archive-import/mungil-engine-run14-final/MUNGIL-Run5/RUN14_VALIDATION_LOGS/service-worker-syntax.log
archive-import/mungil-engine-run14-final/MUNGIL-Run5/RUN14_VALIDATION_LOGS/studio-runtime-script-syntax.log
archive-import/mungil-engine-run14-final/MUNGIL-Run5/RUN14_VALIDATION_LOGS/studio-ui-script-syntax.log
archive-import/mungil-engine-run14-final/MUNGIL-Run5/aetherfall-workspace/.grok/preview.log
archive-import/mungil-engine-run14-final/MUNGIL-Run5/aetherfall-workspace/attachments/THE_LIGHT_WITHIN_Album01_Weekly_Demo_Blueprint_v1.zip
archive-import/mungil-engine-run14-final/MUNGIL-Run5/mungil-editor-sidecar/baseline/mungil-ultimate-agent-kit.zip
archive-import/untitled (1)/assets/.aistudio/.gitignore
archive-import/workspace/workspace/.grok/preview.log
archive-import/workspace/workspace/attachments/THE_LIGHT_WITHIN_Album01_Weekly_Demo_Blueprint_v1.zip
```

**Retirement gate remains closed.** No archive path is deleted in this follow-up. The next safe operation is recovery or documented disposition of the 27 absent entries, followed by a strict validator run against a complete checkout and a separate per-path integration ledger.


## Validator hardening

The read-only archive validator now reports symbolic-link paths explicitly and checks each archive record's declared `files` count against that record's own entry count. These conditions are included in strict-mode failure criteria. Unit tests cover both cases. The validator remains non-mutating: it does not restore, rewrite, or delete archive files.


## Manifest correction and strict retirement validation

The extractor previously incremented the extracted-file counter before checking `ZipInfo.is_dir()`. Directory records therefore inflated `total_files` without creating file entries. The extractor now skips directory records before incrementing file/byte budgets.

The manifest's seven absent nested ZIP members are retained as provenance entries tagged `kind: nested_archive`; the validator accepts them only when a child archive record exists at the exact path and its `archive_sha256` matches the parent member's SHA-256. Nineteen absent `.log` entries remain in the manifest with an explicit `ignored_artifact` marker and the exact repository ignore-rule reason.

The one absent 2-byte nested `.gitignore` had no matching Git blob, path history, or duplicate content entry in the inspected branches. Its metadata and SHA-256 are preserved in `docs/ARCHIVE_IMPORT_OMISSIONS_RUN64.json`; its content was not fabricated. It is excluded from the materialized-file manifest and remains an explicit unrecovered provenance gap.

After that documented exclusion, the manifest initially declared 2,150 entries and 184,147,441 bytes. The subsequent verified duplicate retirement batch removed nine redundant paths, leaving **2,141 entries** and **173,692,925 bytes**. The strict validator is now part of Android CI, so future archive path/count/hash drift fails the build. This validates the committed snapshot; it does not claim every archive package has been integrated into runtime.


## Extraction counter regression test

The archive extractor now exposes a small pure accounting helper. Unit tests prove that ZIP directory records do not increase the extracted-file count or byte budget, while regular file entries do. The Android CI runs the full Python test suite and strict archive-manifest validation before Gradle tests/builds.


## Verified duplicate retirement batch (RUN64)

Ten redundant paths were removed after SHA-256 equality, retained canonical paths, and repository text-reference checks. The manifest was updated in the same commit so every removed path is reflected in its per-archive and top-level file/byte totals. Full path/hash/size/replacement rationale is preserved in `docs/REPOSITORY_DEDUPLICATION_RUN64.json`.

- Removed paths: 10
- Removed checkout bytes: 10454979
- Manifest entries: 2140
- Manifest bytes: 173692462
- Retained unique source snapshots, models, textures, audio, Android resources and build-referenced APK.
- Git object storage may not shrink by the full deleted byte count because identical blobs remain referenced by canonical paths and prior commits.

A further hidden `.grok/favicon.svg` copy was retired after confirming exact hash/size equality with `public/favicon.svg` and no references to the hidden path. The public favicon remains in place.
