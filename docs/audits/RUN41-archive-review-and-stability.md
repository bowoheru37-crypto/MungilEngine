# RUN41 — ZIP Extraction, Redundancy and Runtime Audit

Date: 2026-11-30  
Branch: `feature/run41-safe-archive-extraction-and-runtime-fixes`  
Parent: `feature/run40-archive-extraction-audit`

## ZIP extraction result

**Verified from the feature-branch Git tree after the extraction workflow completed:**
- 18 root-level ZIP archives were extracted.
- 7 additional nested ZIP archives found inside the extracted workspaces were also extracted.
- Total: **25 ZIP archives processed**.
- **0 ZIP files remain** anywhere in the branch tree (case-insensitive `.zip` path check).
- 1 RAR file remains; RAR extraction was outside this ZIP-only operation.
- 2,151 archive entries were extracted across the 25 archives (2,064 root archive entries + 87 nested archive entries).
- Expanded file payload: **184,147,443 bytes** (183,990,815 root pass + 156,628 nested pass).
- Extracted files remain separated under `archive-import/<archive-name>/` or alongside their nested ZIP parent to preserve provenance and prevent filename collisions.
- The workflow removes an original ZIP only after path validation, symlink/encryption checks, decompression limits, CRC validation, extraction-size verification and successful extraction.
- No archive content was overwritten. No failed ZIP was reported by the completed extraction passes.

### Root ZIP source set

`3sisters.zip`, `50-haunted-sundanese-traditional-house.zip`, `LowApp-AIDE-Template.zip`, `OmniDevStudio.zip`, `SketchwarePro_Engine_v1.0.0.zip`, `T3D-Engine-itelA70-LowRAM-Release-APK.zip`, `WASM_Engine_v8_Ultimate.zip`, `aetherfall-itel-a70-optimized.zip`, `engine_core_stage1.zip`, `grok-workspace-1.zip`, `grok-workspace-2.zip`, `mungil-ai-game-platform-prototype.zip`, `mungil-android-run14-scaffold.zip`, `mungil-engine-run14-final.zip`, `mungil-studio-run14-pwa.zip`, `mungil-ultimate-agent-kit.zip`, `untitled (1).zip`, `workspace.zip`.

Nested ZIPs were also found in the T3D package, Aetherfall attachments, Grok workspace attachments, RUN14 Aetherfall attachments and Mungil agent-kit baselines. All 7 nested archive instances were extracted and removed.

## Redundancy scan

Git tree inspection covered **2,126 files** under `archive-import/`.
- 319 identical Git-blob groups were found.
- 1,474 paths belong to those duplicate groups.
- The identical-blob check is exact content identity, not filename similarity.
- Git stores identical blobs once internally, but each duplicate path still expands the checkout/worktree and makes provenance harder to navigate.

**Deduplication was intentionally not applied to imported source snapshots.** Identical files can occur in distinct historical projects, license packages, build outputs, or archive copies. Preserve the raw extraction layer until a canonical active source and license/provenance have been reviewed. The next cleanup should produce one curated integration layer, then remove duplicate *working copies* only after verifying that unique project context and attribution remain available.

## Source review: useful ideas vs unsafe code

The extracted projects contain Java/GLES2, Kotlin/Android, TypeScript game logic, rendering utilities, asset pipelines, editor prototypes and 3D assets. These are research inputs, not automatically trusted production code.

### Candidate findings

1. **engine_core_stage1**
   - `FixedLoop`: fixed-step accumulator and bounded update count are useful concepts. Constructor lacks validation for positive Hz/maxSteps.
   - `SpriteBatch`: preallocated vertex/index buffers and texture/tint batching are useful. Review found missing input finite/size validation, no rotated-sprite viewport culling, and shader/program cleanup gaps on repeated creation or partial compile failure. Do not port without lifecycle/context-loss fixes and device profiling.
   - `Pak`: compact binary asset container is a useful concept, but parser validation needs stronger header/dataStart/total-size checks and bounded `readAll` allocation to prevent malformed-input OOM.
   - `Rle`: zero-allocation decompression is useful, but source/destination range validation and overflow-safe arithmetic should be added before reuse.
   - `World`: struct-of-arrays is a promising low-allocation design; validate capacity and mutation invariants before integrating.

2. **T3DMathPool**
   - A static ring pool can return an object still held by a caller after wraparound.
   - Shared static matrix scratch storage is not safe for concurrent calls.
   - Avoid adopting the claimed zero-GC behavior without ownership/lifetime and thread-confinement contracts.

3. **SketchwarePro ObjectPool**
   - A double-free can enqueue the same object multiple times, allowing two callers to obtain the same instance.
   - Pool accounting and maximum-created semantics are incomplete.
   - Do not integrate without duplicate-return detection, lifecycle tests and a strict capacity policy.

4. **SketchwarePro ResourceManager**
   - Bitmap decoding is not bounds-first; large images can cause memory spikes/OOM.
   - Recycling an evicted bitmap can invalidate a bitmap still referenced by a caller.
   - Cache budget of one-eighth of the app heap is too aggressive for low-RAM devices.
   - `dispose()` can release SoundPool twice via `clearSoundMap()` plus its own release.
   - Sound stream bookkeeping keyed by sound ID cannot accurately track multiple concurrent streams.
   - Initialization and map access need lifecycle/thread-safety guarantees.
   - These classes are retained as research only and are not wired into the production runtime.

## RUN41 runtime changes

- Fixed the RUN40 compile defect: declared the missing volatile TTS generation counter. The earlier CI error was precisely `Unresolved reference: ttsGeneration` in `SoundEngine.kt`.
- Made TTS reference/readiness/generation state volatile, guarded initialization, and bounded spoken text length and numeric pitch/rate inputs.
- Added safe fallback handling for malformed/non-finite generated SFX parameters.
- Bounded concurrently active native `AudioTrack` instances to four. Excess effects are dropped non-blockingly instead of creating unbounded native resources.
- Moved AudioTrack release into a coroutine `finally` path so cancellation or stop exceptions do not skip release; the permit is always returned.
- Reduced duplicate save-payload byte-array allocation.
- Bounded pixel-grid size and stored text length before parsing/persistence.
- No new runtime dependencies or large assets were added to the active Android source.
- Removed nullable assertions from LM Studio URL allowlist validation and added regression coverage for private IPv4 boundaries (10/8, 172.16/12, 192.168/16, loopback, link-local, and adjacent public ranges).

## Validation status

- ZIP extraction workflow completed successfully and branch tree verification found zero ZIP files.
- The Android CI job for the latest runtime changes is being rerun; test/build status must be read from the latest GitHub Actions run before merge.
- RUN40's earlier CI failed on the missing `ttsGeneration` declaration; that defect is fixed in RUN41.
- No physical-device measurements are available yet. Therefore no blanket claim of zero NPE/OOM/FC, zero leaks, or stable 60 FPS is made.
- Required device gates: startup cold/warm TTID/TTFD, long-session heap/RSS trend, allocation/GC pause profile, ANR/crash exit reasons, 16.7 ms frame budget on 60 Hz hardware, audio track count under SFX stress, background/foreground and repeated ViewModel recreation.
- The extracted RAR `18-basemodel.rar` is preserved and has not been modified.

## Research references

- Android memory overview: https://developer.android.com/topic/performance/memory
- Android memory management: https://developer.android.com/topic/performance/memory/manage-app-memory
- Android performance issues (ANR, crashes, slow frames, games): https://developer.android.com/topic/performance/issues
- Android performance measurement and allocation/GC analysis: https://developer.android.com/topic/performance/measuring-performance
- Android Studio Profiler: https://developer.android.com/studio/profile/
- Startup profiling and Macrobenchmark: https://developer.android.com/topic/performance/appstartup/analysis-optimization
- Android 17 memory efficiency: https://android-developers.googleblog.com/2026/06/prioritizing-memory-efficiency-steps-for-android-17.html

## Next safe development sequence

1. Finish CI unit tests + debug/release builds; fix any new failures.
2. Produce a curated inventory of candidate source modules and their licenses/provenance.
3. Port only independently testable improvements: bounded binary readers, robust RLE validation, fixed-step loop validation, renderer context lifecycle and safe resource budgeting.
4. Add property-based/fuzz tests for archive/Pak/RLE/import parsers; run static analysis and dependency/license scans.
5. Benchmark on low-memory Android hardware before adopting renderer/audio changes.
6. Keep `archive-import/` as immutable research evidence until curated modules have passed tests and unique historical material is preserved.
