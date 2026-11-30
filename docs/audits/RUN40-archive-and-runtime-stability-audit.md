# RUN40 — Archive and Runtime Stability Audit

Date: 2026-11-30  
Base: `main` at `d41d4dcbb4d90d66f49d90fa1e59560d228799c9`  
Branch: `feature/run40-archive-extraction-audit`

## Scope and repository inventory

The recursive Git tree was complete (177 entries; GitHub reported `truncated=false`). It contains 18 ZIP archives and one RAR archive. The inventory below records the exact paths, byte sizes and Git blob IDs so extraction can be performed deterministically and checked against the source.

| Archive | Bytes | Git blob |
|---|---:|---|
| `3sisters.zip` | 2,703,529 | `2566e6307c8285c162654120fc93653874903d3e` |
| `50-haunted-sundanese-traditional-house.zip` | 7,166,456 | `455d6c369b6fb8a79e5b2210ebe04de40dd28fe1` |
| `LowApp-AIDE-Template.zip` | 20,710 | `52e78ed2853c041bf158b53335ceb522896c7d21` |
| `OmniDevStudio.zip` | 18,105 | `1c18d7359606f065e5a5c1f6183164fbef52e158` |
| `SketchwarePro_Engine_v1.0.0.zip` | 19,037 | `73e2b676c8eb5018dcfdcc255e0a7016cf198e2b` |
| `T3D-Engine-itelA70-LowRAM-Release-APK.zip` | 19,481,060 | `b8dc6f5bc8156191d7810f4e2aa1747bab186cc3` |
| `WASM_Engine_v8_Ultimate.zip` | 34,819 | `d810d5b0c1ac85082232a6409bdc0ca4dab7c10b` |
| `aetherfall-itel-a70-optimized.zip` | 11,803,847 | `d20c668abed511c05de6b83defc1dbd380a9f369` |
| `engine_core_stage1.zip` | 18,999 | `fa4f8ca032b46148c13ed8908bae67cd35135efc` |
| `grok-workspace-1.zip` | 13,646,115 | `e6421db5a987ded44d9ae30ef85d18c6c987f6eb` |
| `grok-workspace-2.zip` | 3,661,944 | `f2dcd95a46ce831746cc8379a94134a1db4afae8` |
| `mungil-ai-game-platform-prototype.zip` | 336,776 | `e66a49d9340e037713bf2194c3032f880c331cbe` |
| `mungil-android-run14-scaffold.zip` | 138,632 | `c51068946ec0e56e52a64d1e75c49b194921b371` |
| `mungil-engine-run14-final.zip` | 14,517,799 | `66bac577434a9b7eedc0498fffa5722de1f23d14` |
| `mungil-studio-run14-pwa.zip` | 126,086 | `012db4585e64769950b239d745bf2bc0e228d2ea` |
| `mungil-ultimate-agent-kit.zip` | 18,152 | `c26e63389cb20869ff90a47bdba45764bca680ad` |
| `untitled (1).zip` | 22,260,425 | `5e16a96fa108f86a93ac76f453281fb1d7f909a3` |
| `workspace.zip` | 13,612,596 | `53682de1e9aeae5a5aaea873bc99e2beabffa3d4` |

Additional archive (not ZIP): `18-basemodel.rar` — 171,680 bytes.

## Extraction status — blocked, not falsely marked complete

The connected GitHub repository interface can inspect the recursive tree and UTF-8 source files, but its repository fetch endpoint explicitly does not support binary downloads. The available GitHub binary download action is limited to workflow artifacts, not arbitrary repository blobs. The execution environment also could not retrieve the raw ZIP URL. Consequently, this branch does **not** claim that the 17 ZIPs or the RAR have been extracted. No archive was deleted, overwritten, or treated as redundant.

To complete extraction safely, binary archive bytes must be made available to a ZIP/RAR-capable workspace. Extract each archive into its own isolated directory under `archive-import/<archive-basename>/`; reject path traversal, absolute paths, symlinks escaping the target, duplicate/case-colliding paths, and decompression bombs. Record per-entry size and SHA-256, then compare duplicate files by content hash before deduplicating. Preserve unique assets, licenses, attribution and historical source snapshots. Do not commit generated APKs, caches, build outputs, or duplicate dependencies.

## Runtime changes made in RUN40

1. **TTS lifecycle:** `SoundEngine` now has a synchronized shutdown path that stops and releases `TextToSpeech`, clears the static reference and invalidates late initialization callbacks with a generation token.
2. **ViewModel lifecycle:** `MainViewModel.onCleared()` stops the tracker and releases TTS resources, avoiding a process-wide TTS reference outliving the UI owner.
3. **TTS resilience:** speech operations tolerate platform-service exceptions during backgrounding or service restart.
4. **Save timestamp correctness:** save timestamps now format with an explicit UTC timezone. The previous formatter emitted a literal `Z` while using the device's local timezone, which could mislabel local time as UTC.
5. No new dependencies, assets, models or UI changes were introduced.

## Initial findings and remaining validation

- Main contains native Kotlin/Compose source, JVM tests, CI workflow, generated HTML assets and the 17 ZIP + one RAR archive inventory.
- RUN39 remains a separate draft PR (#19); RUN40 was branched from stable `main` so that RUN39 is not silently merged or treated as validated.
- The current `main` commit status reports only Vercel deployment rate-limit failures (retry window stated by Vercel as 24 hours); this is not an Android compilation result.
- Required next gates: run JVM tests, assemble debug and minified release APKs, inspect APK size/R8 output, then profile on physical low-RAM Android hardware for frame pacing, allocation rate, GC pauses, RSS/heap growth, audio resource release, ANR and force-close behavior.
- Do not claim NPE/OOM/FC/leak-free status from static inspection alone. Use reproducible crash traces, heap dumps, allocation recordings and long-session device tests.

## References

- Android memory management and lifecycle-aware release: https://developer.android.com/topic/performance/memory/manage-app-memory
- Android low-memory killer and Memory Profiler: https://developer.android.com/topic/performance/issues/lmk
- Android performance diagnosis (ANR, slow rendering, memory, startup): https://developer.android.com/topic/performance/issues
- Jetpack Compose Baseline Profiles: https://developer.android.com/develop/ui/compose/performance/baseline-profiles
- Android 17 memory efficiency guidance (R8, image footprint, leak detection, memory trimming and profiling): https://developer.android.com/blog/posts/prioritizing-memory-efficiency-steps-for-android-17
