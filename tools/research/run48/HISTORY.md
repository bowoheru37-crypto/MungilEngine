# RUN48 History

## 2026-11-30 — Research curation and next-stage integration

- Created `feature/run48-research-curation-integration` from `feature/run47-visual-engine-research-integration`; RUN47 and draft PR #24 remain preserved.
- Reviewed the RUN47 AssetManager, tests, repository acquisition shell script, ZIP extractor, and Gradle configuration through GitHub file inspection.
- Confirmed app configuration: Kotlin/Compose, Java 17, minSdk 24, targetSdk 36. The dependency list is currently lean and does not include a full game-engine framework.
- Confirmed RUN47 AssetManager remains a logical metadata inventory, not a native Bitmap/GPU resource owner. This distinction is documented in the research plan.
- Expanded the ZIP extractor with streamed expanded-size enforcement, case-insensitive duplicate path detection, exact destination naming, and rollback cleanup when extraction fails.
- Updated the acquisition runner to use namespaced ZIP destination names so ZIPs with identical basenames in different repository folders do not overwrite each other.
- Added adversarial standard-library regression tests for valid archives, traversal, absolute/drive paths, duplicate entries, symlinks, and pre-existing destinations. These tests are committed but **not executed** in this environment.
- Identified ambiguous duplicate-ID behavior in generated asset registration and an ownership contract gap in `unloadUnused()`; these remain open source-level design issues.
- Performed initial repository searches across sprite, tilemap, atlas, rigging, Spine, video/film, CGI, cutscene, VFX, shader, camera, mocap, particle, procedural nature, physics, mechanics, engine, design, constructor, and VM/compiler domains. Search results were uneven and did not establish a verified 315-repository ranked list.
- Added a research matrix, curation rubric, seed set, architecture decisions, reference links, acceptance gates, and execution sequence in `RESEARCH_AND_INTEGRATION_PLAN.md`.
- Reviewed Android bitmap memory guidance and GitHub SBOM guidance; references are listed in the research plan.

## Not executed in this environment

- No external repository clones were completed.
- No ZIP archives were downloaded or extracted.
- No Gradle build, unit test, lint, static-analysis, dependency scan, APK/AAB build, emulator test, or Android device profiling was run.
- No claim is made that OOM, GC pauses, ANR/FC, memory leaks, or frame-time regressions have been eliminated.

## Next entry template

For every subsequent run, append:
- Date/time and branch.
- Exact files changed and rationale.
- Source repository + immutable commit SHA + license.
- Commands actually executed and exit status.
- Tests and measurable baseline/result (APK size, frame p50/p95/p99, allocations/frame, heap/native/graphics memory).
- Remaining risks and rollback path.
