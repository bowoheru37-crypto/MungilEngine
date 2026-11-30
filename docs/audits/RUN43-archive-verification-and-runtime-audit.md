# RUN43 — Archive Verification and Runtime Audit

Date: 2026-11-30  
Branch: `feature/run43-zip-extraction-audit`  
Base: `main`

## Archive inventory

- The complete recursive Git tree contains 2,918 entries and reports `truncated=false`.
- No `.zip` files remain in the current repository tree.
- RUN41's committed audit records 25 ZIP archives (18 original plus 7 nested) extracted and CRC-verified, with 2,151 regular extracted files and 184,147,443 uncompressed bytes. The RUN41 manifest is retained as provenance.
- RUN43 is based on the current `main`, so it inherits the extracted archive contents. No additional ZIP extraction was necessary.
- The only tracked RAR is `18-basemodel.rar` (171,680 compressed bytes).

## RAR content comparison

The RUN43 GitHub Actions workflow extracted the RAR into a temporary runner directory using 7-Zip and compared SHA-256 for every regular archive member against every other tracked repository file.

| Metric | Result |
|---|---:|
| Extracted regular files | 1 |
| Exact content matches already tracked | 0 |
| Unique files not present elsewhere | 1 |
| Entire RAR redundant | No |

**Decision:** retain `18-basemodel.rar` on `main`. Its extracted content is unique; deleting it would discard source material. The comparison was by file content hash, not by filename. The exact report is attached to GitHub Actions run `46440481771` as artifact `run43-rar-content-report`.

The workflow only removes the RAR from `main` when every extracted regular file is already represented by identical content elsewhere. That safety condition was false, so no deletion occurred.

## Existing duplicate assets

The current tree contains seven copies of `herald.glb`, all with the same Git blob ID `56ce70e2a9847ba2ad2ff5fb7154234266dbeba0` (1,035,580 bytes each). These copies are inside separate imported workspace snapshots. They preserve archive provenance and should not be deleted until consumers and snapshot-retention requirements are reviewed.

Four root-level GLB assets are distinct:
- `atelier-character.glb` — 3,164,812 bytes
- `atelier-warm-earth.glb` — 1,564,680 bytes
- `atelier.glb` — 3,152,904 bytes
- `qipao.glb` — 4,401,064 bytes

The root also contains three Atelier JSON sidecars: `atelier-joint-motion-audit.json`, `atelier-rig-audit.json`, and `atelier-setup.json`. Their exact model associations and runtime references must be confirmed before moving or renaming them. No asset relocation or deletion is made in this audit-only change.

## Runtime review — evidence and follow-up

The active Android source was reviewed, including `SoundEngine.kt`, `StorageRepository.kt`, `SaveImportGuard.kt`, `DeviceProfiler.kt`, `GameSimulation.kt`, `MainViewModel.kt`, Gradle configuration and CI.

### Risks worth measuring

1. **Audio burst/resource pressure:** each SFX request launches asynchronous work, synthesizes PCM and can create a separate static-mode `AudioTrack`. Tracks are released after playback, including failure paths, but there is no explicit admission limit for concurrent voices. Under event bursts this can create transient native allocations and resource contention. Next safe step: measure peak simultaneous tracks and dropped/late SFX on low-end devices, then add a bounded voice budget or shared streaming mixer only if measurements justify it.
2. **PCM worker retention:** the reusable PCM buffer is held in a `ThreadLocal` on the Default dispatcher. Its per-thread footprint is bounded (11,025 samples), but the actual number of worker threads and retained arrays should be measured rather than assumed.
3. **Save encoding allocation:** local save serialization currently encodes the same JSON string to UTF-8 more than once to validate and return its byte count. This is a small, infrequent allocation opportunity, not a frame-loop bottleneck.
4. **Runtime leak/crash claims:** static source review cannot prove absence of NPE, OOM, force-close, ANR, GC pauses or leaks. Long-session heap/native allocation recordings and physical-device crash/exit evidence are required.
5. **Dead/orphan code:** no source was removed based only on names or apparent inactivity. Deletion requires reference/call-graph evidence and a passing build/test run.

### Conservative optimization policy

- Keep the existing R8 optimized release configuration; inspect mapping, usage and configuration reports before adding keep rules.
- Avoid adding runtime libraries, model weights or asset packs for optimizations that can be implemented with existing platform APIs.
- Prioritize bounded queues, explicit resource ownership, lifecycle cleanup, viewport culling, allocation reduction in hot loops and lazy loading of non-critical assets.
- Do not introduce broad object pools without allocation profiling; pools can increase retained heap and synchronization overhead.
- Add regression tests around resource limits, save/import bounds, lifecycle transitions and deterministic simulation before changing behavior.

## Validation

- RAR extraction and exact-content comparison: passed.
- RAR deletion gate: correctly skipped because one extracted file is unique.
- ZIP inventory: zero ZIP archives remain in the current tree; RUN41 extraction manifest and audit are the provenance.
- Android CI on this branch: pending at the time this report was written. Do not infer build/test success until the workflow concludes.
- No physical low-RAM device profiling was performed in this audit.

## References

- Android memory guidance, profiling, leak diagnosis and memory budgets: https://developer.android.com/topic/performance/memory
- Android memory management, R8 and keep-rule guidance: https://developer.android.com/topic/performance/memory/manage-app-memory
- Android performance issue diagnosis (ANR, crash, rendering and startup): https://developer.android.com/topic/performance/issues
- Android slow/frozen frame diagnosis and Perfetto FrameTimeline: https://developer.android.com/topic/performance/issues/render
- Android performance measurement and Macrobenchmark: https://developer.android.com/topic/performance/measuring-performance
- Android 17 memory efficiency guidance: https://developer.android.com/blog/posts/prioritizing-memory-efficiency-essential-steps-for-android-17
- WebGL memory and context-loss best practices: https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API/WebGL_best_practices
- Three.js resource disposal guidance: https://threejs.org/manual/pages/cleanup.html
- Three.js object disposal details: https://threejs.org/manual/pages/how-to-dispose-of-objects.html
