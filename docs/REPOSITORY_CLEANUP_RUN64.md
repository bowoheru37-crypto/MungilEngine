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
