# MUNGIL RUN56 — Foundation Stabilization Audit

**Date:** 2 December 2026 (UTC)  
**Repository:** https://github.com/bowoheru37-crypto/MungilEngine  
**Base:** `e44f478eff4e7e67db396d9de42c6bf3c442bbb5` (RUN54 mainline)  
**Branch:** `stabilization/run56-foundation-hardening`  
**Status:** Candidate in open PR #45; not merged. Latest follow-up commit: `b36da4f693994bf451b2868cd32942d8dbd3f062`. GCC, Clang and Gradle dependency-submission checks passed for this commit; Android JVM tests and APK assembly are still running. Physical-device and remaining release-gate validation are pending.

## 1. Source-of-truth boundaries

- Android application: Kotlin / Jetpack Compose in `app/`.
- Portable runtime core: independent C99 library in `portable-core/`.
- Historical Web/Studio TypeScript workspace: maintained separately; this repository is not its mirror.
- No forced Kotlin/C99/WASM integration is introduced. Integration requires explicit ABI, ownership, threading, lifecycle and benchmark contracts.

## 2. Verified baseline

- Mainline commit: `e44f478eff4e7e67db396d9de42c6bf3c442bbb5`.
- Mainline Android CI: success on RUN54 commit.
- Portable Core CI: GCC and Clang success on `ab5343d97eb99e9337d848fbc1b629b2c1de062d`.
- Existing PR #42 RUN53 hardening head: four checks succeeded (Android, GCC, Clang, Gradle dependency submission), but its base ref was behind current main.
- Existing PR #43 RUN55 head: three checks succeeded, but its platform-wide cleartext permission requires security review.
- Mainline source still contained timestamp-modulo MCP entity IDs and an unbounded append path.

## 3. Changes ported onto current mainline

The candidate ports the reviewed RUN53 hardening from PR #42 onto a branch created from the RUN54 mainline code base:

1. Bound scene entities, event rules, wizard games and projectile populations.
2. Add collision-checked IDs and normalization/size limits for persisted project metadata.
3. Make settings updates compare-and-set before persistence, with a serialized persistence boundary.
4. Correct the MCP UI/status contract to report implemented handlers separately from planned/disabled tools.
5. Extend portable C99 save-format malformed-input, boundary and atomicity tests.
6. Preserve the existing Android UI layout and CSS-free native UI behavior.
7. Update repository status documentation without deleting historical artifacts.

Additional RUN56 corrections:
- Regenerate the candidate MCP entity ID from the latest state on every CAS retry. This prevents a concurrent insertion from being misreported as a capacity failure after an ID collision.
- Replace a fixed wizard-game creation timestamp with a current UTC timestamp.
- Correct Qolbu MCP help text to report the actual 7 implemented handlers and 9 planned/disabled tools.
- Add regression coverage for timestamp formatting and truthful MCP status text.
- Preserve an intentionally empty wizard-game list instead of silently restoring starter games after restart; use starter games only when the stored JSON is absent or invalid.
- Reject invalid nested scene grouping, keep child local transforms synchronized after direct child edits, and use absolute/non-uniform-safe collider bounds.
- Bound packed MPAK7 input size before decompression and reject control characters in persisted wizard metadata.

## 4. Security and repository hygiene findings

- RUN55 introduces `base-config cleartextTrafficPermitted="true"`, which is platform-wide, not a private-host allowlist. Provider-side URL validation, HTTPS-only remote providers, redirect rejection and request bounds remain mandatory. This setting must not be treated as a narrow network permission.
- Repository contains large historical `archive-import/` trees and binary assets. No file or branch is deleted. Deduplication requires byte hashes, path/reference analysis, provenance and license review.
- Existing binary assets (including GLB and archives) are not assumed to be runtime dependencies merely because they are tracked.
- Do not change the existing save schema or public C ABI without versioned compatibility tests.

## Runtime observations queued for the next hardening slice

### Audio lifecycle and allocation

The current Kotlin `SoundEngine.writePcmStatic` creates a new `AudioTrack` for each BGM step and SFX, then launches a delayed coroutine to stop/release it. The per-thread PCM scratch buffer reduces sample-array churn, but it does not remove AudioTrack object churn or bound concurrent AudioTrack instances. This is a measurable low-end-device risk, not yet a confirmed leak. Next pass should prototype a bounded reusable streaming track or a single mixer/queue, add concurrency/lifecycle tests, and benchmark latency, CPU, allocations and audio underruns before replacing the current path.

### Network validation

- `LmStudioConfig.validateBaseUrl` requires explicit opt-in for HTTP and validates IPv4 private/loopback ranges, but its current private-host helper does not recognize IPv6 ULA/link-local ranges. Add explicit IPv6 parsing and tests only if private IPv6 LAN endpoints are a supported requirement.
- `HttpMultimediaGeneratorProvider` rejects redirects and limits request/response sizes; retain these protections.
- RUN55 Android `base-config cleartextTrafficPermitted="true"` is platform-wide. It is a compatibility trade-off, not a private-network host allowlist; do not promote it to main without an explicit security review.

### Import and persistence

- `SaveImportGuard` already bounds raw import size, JSON nesting, world ID-list counts and selected numeric fields.
- Follow-up audit must cover top-level counters, world-state list normalization, save-slot/payload identity consistency, touch-control persisted ranges and recovery behavior after corrupt preferences.
- Never change save schema or migration semantics without compatibility fixtures for every supported version.

## 5. Repository inventory and duplicate review

A recursive Git tree inventory was inspected at the RUN54 base commit `e44f478eff4e7e67db396d9de42c6bf3c442bbb5`:

- 2,969 total tree entries; 2,289 file blobs.
- 1,123 unique blob SHAs across those files.
- 326 groups contain byte-identical Git blobs at multiple paths.
- 1,166 paths are additional copies beyond the first occurrence in each group.
- Logical duplicate checkout size is approximately 113,268,001 bytes (about 108 MiB). This is not an estimate of Git packfile savings: Git object storage already deduplicates identical blob objects.
- `archive-import/` contains 2,125 files with approximately 184,471,822 bytes of logical file size.

Largest duplicate groups include:
- Five identical 17,315,106-byte `studio (1).html` copies.
- Two identical 10,373,981-byte APK copies.
- Seven identical 1,035,580-byte `herald.glb` copies.
- Three identical 1,537,642-byte bundled `three.mjs` copies.
- Five identical 278,663-byte Studio HTML/runtime copies.

Decision: no file was deleted or moved. Identical blobs do not prove equivalent ownership, canonical path, packaging role, license, or runtime reachability. A separate deduplication proposal must classify canonical source, historical snapshot, deploy artifact, user attachment and licensed asset before any path is removed. Preserve at least one verified canonical copy and retain historical provenance.

## 6. Validation status

| Check | Status |
|---|---|
| PR #45 head `b36da4f693994bf451b2868cd32942d8dbd3f062` — portable GCC | PASS |
| PR #45 head `b36da4f693994bf451b2868cd32942d8dbd3f062` — portable Clang | PASS |
| PR #45 head `b36da4f693994bf451b2868cd32942d8dbd3f062` — Gradle dependency submission | PASS |
| PR #45 Android JVM tests | RUNNING at report update |
| PR #45 debug/release APK assembly | WAITING for Android JVM tests |
| New wizard-list, scene hierarchy and RLE regressions | Awaiting Android JVM test result |
| Kotlin strict/static analysis | NOT CONFIGURED as a separate CI gate |
| Storage migration and corruption tests | PENDING |
| Network security review / PR #43 | BLOCKED: platform-wide cleartext permission remains unmerged |
| Physical Android / itel A70 | NOT RUN |
| Web/Studio source mirror verification | OUT OF SCOPE for this native repository pass |

No merge, physical-device benchmark, release signing, deployment, or archive cleanup is claimed.

Portable C99 GCC/Clang sanitizer CI passed on the current code head. Android JVM tests and APK assembly remain pending at the time of this report update. No physical-device benchmark, release signing, deployment, or archive cleanup is claimed.
