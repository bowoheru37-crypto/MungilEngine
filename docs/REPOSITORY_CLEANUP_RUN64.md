# Repository Cleanup Audit — RUN64 (Reconciled)

**Date:** 4 December 2026  
**Repository:** `bowoheru37-crypto/MungilEngine`  
**Branch:** `maintenance/repository-cleanup-run64`  
**Base:** `main` at `85877a6f31ace858759b7abcbe352866f915fcc4`

## Scope and safety boundary

This audit reconciles the archive import, removes only exact-hash duplicate paths with retained canonical copies, and hardens the manifest validator. It does not rewrite Git history, delete entire source packages, or claim that archive presence means runtime integration.

## Current verified manifest state

- Archive records: **25**.
- Manifest entries: **2,140**.
- Sum of per-archive file counts: **2,140**.
- Declared and calculated uncompressed bytes: **173,692,462**.
- Materialized files below `archive-import/` (excluding the manifest): **2,114**.
- Intentional, hash-linked nested ZIP source omissions: **7**.
- Explicitly ignored `.log` artifacts: **19**.
- Unexplained missing materialized paths: **0**.
- Extra archive paths: **0**.
- Duplicate manifest paths: **0**.
- The separate 2-byte nested `.gitignore` source entry remains unrecovered and is recorded in `docs/ARCHIVE_IMPORT_OMISSIONS_RUN64.json`; its content was not fabricated and it is not counted as integrated.

The 26-file difference between manifest entries and materialized files is exactly 7 nested ZIP members plus 19 ignored log artifacts. The strict validator checks per-archive counts, aggregate counts/bytes, safe paths, symlinks, file sizes, SHA-256 values, and the exact rules for intentional omissions.

## Duplicate retirement ledger

Ten paths were removed after exact SHA-256 and size comparison, canonical-path retention, and reference checks. Total checkout bytes removed: **10,454,979**. Full source path, retained path, archive, size, digest, and rationale are recorded in `docs/REPOSITORY_DEDUPLICATION_RUN64.json`.

No whole archive, unique model, texture, audio asset, Android resource, or build-required artifact was removed.

## Validator hardening in this continuation

The omission exception is now fail-closed:

- A missing `ignored_artifact` is accepted only when its path ends in `.log` and the exact repository ignore-rule reason is present.
- Symlinks cannot be accepted as intentional omissions.
- A missing nested ZIP is accepted only when an exact child archive record exists, its output directory is safe and inside `archive-import/`, and its archive SHA-256 matches the parent entry.
- Added negative regression tests for a non-log path falsely labelled as ignored and for a symlink falsely labelled as an ignored log.

The validator is read-only. It never restores, rewrites, or deletes archive files.

## CI and merge gate

The PR branch is **29 commits ahead of main and 0 behind** at the latest recorded comparison. Android CI and Gradle dependency submission were queued/in progress on commit `a695e16729817a734b62537d2616f5a1b13d44df` at the last check. Do not merge until both conclude successfully on the exact latest head and the PR diff is reviewed. Preview status alone is not a substitute for Android build/test verification.

## Retirement decisions

### Safe in this pass

- The ten exact duplicate paths listed in the deletion ledger.
- The manifest and documentation updates that describe those exact removals.
- The stricter validator and its regression tests.

### Still blocked

- Entire `archive-import/` packages and historical source snapshots.
- Root-level `Compressedfile.zip`, `18-basemodel.rar`, and unique `.glb` model assets.
- Parallel Kotlin package trees and legacy adapters.
- Research documents or code that may remain referenced by builds, tests, CI, packaging, external workflows, or migration guides.

A path can be retired only after its provenance and license are established, a canonical replacement is committed, source/build/test/CI/docs references are searched, parity and regression tests pass, unique notices/assets are preserved, and a rollback point is available.

## Outstanding work

1. Wait for Android CI and Gradle dependency submission on the latest PR head.
2. Audit archive contents by project and by path, recording `adopt`, `adapt`, `reference`, `quarantine`, or `reject` disposition.
3. Recover the 2-byte `.gitignore` only from the original source archive or another verified source; do not reconstruct it from a guess.
4. Audit root-level compressed packages and model assets for provenance, licensing, content hashes, runtime use, and dependencies.
5. Integrate candidates behind explicit Android, portable C99, WASM, and Web/Studio adapters; do not infer cross-runtime parity from file presence or CI compilation.
6. Retire additional paths only in small, independently tested batches.

## Explicit non-claims

This audit does not claim all archive entries have been individually code-reviewed, all licenses are cleared, all source packages are integrated, the archived APK is safe to distribute, browser export is production-ready, or low-end physical-device performance has been verified.
