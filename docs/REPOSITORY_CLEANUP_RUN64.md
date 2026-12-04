# Repository Cleanup Audit — RUN64 (Mainline Reconciliation)

**Date:** 5 December 2026  
**Repository:** `bowoheru37-crypto/MungilEngine`  
**Base:** `main` at `1fd68fd40e533fba919db8ae9b27d513f1b92ca3`

## Scope and safety boundary

This continuation retires only nine byte-identical duplicate paths after verifying that each retained canonical path has the same Git blob SHA and after searching for references to each deleted path. It does not rewrite Git history, delete complete source packages, or claim that archive presence means runtime integration.

One 10,373,981-byte APK candidate remains in the repository. A previous RUN64 ledger reports it as a duplicate of `app-release.apk`, but the binary bytes could not be independently retrieved in this pass. It is deliberately retained until a direct byte-level comparison is possible.

## Verified manifest state after the nine retirements

- Archive records: **25**.
- Manifest entries: **2,141**.
- Sum of per-archive file counts: **2,141**.
- Declared and calculated uncompressed bytes: **184,066,443**.
- Expected materialized files below `archive-import/` (excluding the manifest): **2,115**.
- Intentional, hash-linked nested ZIP source omissions: **7**.
- Explicitly ignored `.log` artifacts: **19**.
- Unexplained missing paths: **0**.
- Extra archive paths: **0**.
- Duplicate manifest paths: **0**.
- One unrecovered 2-byte nested `.gitignore` remains separately documented in `docs/ARCHIVE_IMPORT_OMISSIONS_RUN64.json`; its content is not fabricated.

The 26-entry difference between manifest entries and materialized files is exactly seven nested ZIP source members plus 19 ignored log artifacts. Strict CI validates per-archive counts and bytes, safe paths, symlinks, file sizes, SHA-256 values, and intentional-omission rules.

## Duplicate retirement

Nine paths were removed after their current Git blob SHAs were compared with retained canonical paths and found identical. Code search returned no references to the deleted paths. The exact path, canonical path, archive, byte size, Git blob SHA, SHA-256 and rationale are recorded in `docs/REPOSITORY_DEDUPLICATION_RUN64.json`.

- Paths removed: **9**.
- Checkout bytes removed: **80,998**.
- Unique models, textures, audio, source packages, Android resources and build-required artifacts: **preserved**.
- Binary APK candidate: **retained pending direct verification**.

## CI and integrity gate

The Android workflow runs:
1. Python archive regression tests.
2. Strict archive manifest validation.
3. Deduplication-ledger validation of deleted-path absence, retained canonical file size/hash/Git blob identity, and pending binary presence.
4. Android JVM unit tests.
5. Debug and optimized Release APK assembly.
6. Debug/Release APK and R8 mapping artifact uploads.

Do not merge unless every step passes on the exact PR head.

## Remaining work

1. Retrieve the binary APK through a byte-preserving path and compare its SHA-256 with `app-release.apk`; delete it only if the equality is confirmed.
2. Recover the 2-byte `.gitignore` only from the original source archive or another verified source.
3. Continue project-by-project archive provenance, licensing, dependency, runtime and reference audits.
4. Retire further paths only in small, independently tested batches.

## Explicit non-claims

This audit does not claim all archive contents have been individually code-reviewed, all licenses are cleared, all source packages are integrated, the archived APK is safe to distribute, browser export is production-ready, or low-end physical-device performance has been verified.
