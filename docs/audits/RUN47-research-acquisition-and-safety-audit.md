# RUN47 — Change and Safety Audit

## Branch and scope

- Branch: `feature/run47-compiler-decoder-interpreter-script-render`
- Base: `feature/run46-low-level-language-graphics-research`
- Change type: research catalog, repository manifest and isolated acquisition utility.
- Runtime source files: **not modified by RUN47**.

## Inventory

- 5 categories: compiler, decode, interpreter, script, render.
- 10 core + 5 unusual entries per category = 75 category entries.
- Manifest preserves cross-category reuse; acquisition deduplicates canonical `owner/repository` identifiers.
- Licenses are marked `UNVERIFIED`; no source is copied into the engine.

## Safety review of acquisition utility

Implemented safeguards:
- shallow, filtered Git clones; no recursive submodules and no upstream code execution;
- verify existing checkout origin before reuse;
- record checked-out commit SHA;
- skip symlinked directories and files while scanning;
- ZIP entry-count, per-file size, per-archive and cumulative per-repository expansion (4 GiB default), and compression-ratio limits;
- reject absolute paths, drive-qualified paths, traversal, backslashes, encrypted entries, symlinks and special filesystem entries;
- reject duplicate/case-folding/Unicode-normalization path collisions;
- resolve destination paths and ensure they remain under the extraction root;
- stream archive hashing in 1 MiB chunks to avoid reading large ZIP files into memory;
- write a completion marker and only treat a prior extraction as complete when the marker's archive SHA-256 matches;
- clean up a newly created extraction directory on extraction failure;
- preserve upstream ZIPs; extracted content lives in an external research cache.

## Remaining limitations

- No clone or ZIP extraction has been executed in this environment. This branch contains no vendored third-party source and no extracted upstream archives.
- No runtime bug fix is claimed. NPE/OOM/FC/ANR, GC, leaks and frame-time regressions require profiling and reproducible tests against the engine's runtime code.
- The Python utility and its unit tests must be run in a network-enabled environment before treating acquisition as complete.
- License texts, transitive dependency licenses, patents, trademarks, model/data rights and asset provenance still require per-project review.
- Shallow filtered clone can still download substantial working-tree content; large repositories may require storage/time planning.
- ZIP limits are conservative defaults and can be adjusted only after reviewing the archive's provenance and available disk/RAM.
- The extraction utility intentionally does not delete or modify original upstream archives.

## Verification status

| Check | Status |
|---|---|
| Branch creation | Completed |
| Catalog + manifest committed | Completed |
| ZIP acquisition utility committed | Completed |
| Static review of extraction guards | Performed |
| Unit tests | Added; not executed here |
| External Git clones | Not executed |
| External ZIP extraction | Not executed |
| MUNGIL runtime tests/profiling | Not executed |
| Runtime NPE/OOM/FC/GC/leak fixes | Not claimed |\n\nThe latest inspected combined commit status reported three Vercel deployment checks as failed, each pointing to Vercel's build-rate-limit page. These are deployment-provider failures, not evidence of Python test failures. No passing Python test job is currently reported.
