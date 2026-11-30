# RUN41 — Recursive Archive Extraction and Runtime Hardening

Date: 2026-11-30  
Branch: `feature/run41-archive-extraction`

## Archive extraction result

**Completed and verified on the RUN41 feature branch.**

| Metric | Result |
|---|---:|
| Original repository ZIP archives | 18 |
| Nested ZIP archives discovered and extracted | 7 |
| Total ZIP archives extracted | 25 |
| Remaining ZIP files anywhere in branch | 0 |
| ZIP central-directory entries (files + directories) | 2,523 |
| Regular extracted file entries | 2,151 |
| Total uncompressed bytes | 184,147,443 |
| CRC validation | Passed for all 25 archives |
| Remaining RAR | `18-basemodel.rar` (intentionally retained; not a ZIP) |

The authoritative per-archive SHA-256, per-file SHA-256, byte counts and extraction paths are recorded in `archive-import/MANIFEST.json`. The original ZIPs were removed only after all members passed CRC and path/size validation and the extraction batch was committed. No RAR was deleted.

### Extraction safeguards

The standard-library extractor rejects absolute paths, drive paths, parent traversal, symlinks, encrypted members, duplicate/case-colliding paths, suspicious compression ratios, files over 90 MiB, more than 100,000 entries, and more than 2 GiB cumulative uncompressed data. Extraction is staged and published only after the batch validates. Nested ZIPs are discovered recursively and receive their own sibling extraction directory. No extra runtime dependency was added.

## Redundancy findings

Manifest SHA-256 analysis found:

- 2,151 regular files and 980 unique content hashes.
- 325 exact duplicate-content groups, representing 1,171 extra path copies.
- Approximately 95,839,029 bytes of repeated uncompressed content.
- Examples include four identical 17.3 MB studio HTML snapshots and duplicate APK/compiled web assets.

These duplicate paths were retained inside the imported archive snapshots because they preserve the exact layout and provenance of each source archive. Git stores identical blobs by content hash, so retaining the path history does not require storing a separate identical blob per path. No unique files were removed. The extracted archive directory is archival/reference material and is not wired into the Android app source set or packaged APK.

## Runtime fixes in RUN41

1. **TTS lifecycle race:** added a volatile generation token and volatile TTS state/reference; stale initialization callbacks cannot mark a later engine instance ready.
2. **TTS visibility:** declared `android.intent.action.TTS_SERVICE` in manifest `<queries>` for Android 11+ package visibility.
3. **TTS input safety:** blank utterances are ignored, text is capped at 4,000 characters, and non-finite pitch/rate values fall back to neutral values.
4. **TTS cleanup:** the owning ViewModel stops and shuts down the process-wide TTS instance when permanently cleared.
5. **AudioTrack release:** playback cleanup now attempts `release()` in `finally`, including service interruption and partially initialized states.
6. **Generated SFX safety:** custom SFX waveforms and numeric inputs are normalized to finite, bounded ranges before synthesis; added a JVM regression test for malformed values.
7. **Save timestamp correctness:** save timestamps explicitly use UTC rather than appending a literal `Z` to local time.
8. **Exception boundaries:** selected recovery/import paths catch recoverable `Exception` rather than swallowing fatal VM `Error` conditions.

No third-party library, model, audio pack or new runtime asset was added to the Android app module.

## Review of extracted candidate code

Selected source candidates were inspected to avoid blindly merging unsafe or redundant code:

- `engine_core_stage1/FixedLoop.java`: useful fixed-step accumulator pattern, but constructor does not validate positive tick rate or step count. Keep as a reference until tested against the current simulation.
- `engine_core_stage1/SpriteBatch.java`: fixed-capacity batch is a useful GLES reference, but the rotated draw path omits viewport culling and the renderer is not a drop-in replacement for the current Compose Canvas pipeline.
- `SketchwarePro_Engine_v1.0.0/ObjectPool.java`: bounded queue pattern, but it does not guard double-free/duplicate returns or validate constructor bounds.
- `SketchwarePro_Engine_v1.0.0/ResourceManager.java`: do not adopt as-is. It has unsafe lifecycle/cache behavior (recycling evicted bitmaps that may still be referenced, unguarded getters before initialization, and duplicate SoundPool release paths), plus incomplete async sound-load handling.

These sources remain preserved as research references; no unvalidated code was copied into production. Dead-code/orphan-code deletion from the active engine remains gated on call-graph and build/test evidence rather than name-based guesses.

## Validation status

- Recursive archive extraction workflow: **success**.
- Archive inventory: **0 ZIP files remain**; 25 extracted archives are listed in the manifest.
- Android CI: pending on the latest branch head; do not treat compile/tests/release APK as passed until the workflow concludes.
- No physical low-RAM device profiling was run in this session. NPE/OOM/FC/leak-free status is not claimed without heap, allocation, ANR and long-session device evidence.
- The RUN40 changes are carried forward on this branch; `main` has not been modified by RUN41.

## References

- Android memory, lifecycle release, R8, profiling and leak diagnosis: https://developer.android.com/topic/performance/memory
- Manage app memory, memory trimming, R8 and profiler workflows: https://developer.android.com/topic/performance/memory/manage-app-memory
- Android 17 memory-efficiency recommendations (R8, image footprint, leak detection, trimming and profiling): https://developer.android.com/blog/posts/prioritizing-memory-efficiency-essential-steps-for-android-17
- Android TTS initialization and shutdown contract: https://developer.android.com/reference/kotlin/android/speech/tts/TextToSpeech
- Android TTS package visibility requirements: https://developer.android.com/reference/android/speech/tts/TextToSpeech
- Android memory metrics and DEX optimization: https://developer.android.com/topic/performance/memory/metrics
