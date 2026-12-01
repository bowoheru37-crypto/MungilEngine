# RUN53 — Foundation Audit and First Hardening Slice

**Date:** 1 December 2026 (Asia/Jakarta)  
**Base:** `main` at `ab5343d97eb99e9337d848fbc1b629b2c1de062d`  
**Working branch:** `codex/run53-foundation-hardening-mainline`  
**Scope:** source-level inspection and portable C99 save-format regression coverage.

## Verified findings

1. The native-core baseline is RUN51/RUN52, not RUN30. The original RUN53 audit was based on `852f214e6cecd4b42945cb66de9bfcf05d13ca70`; this revalidation branch is based on current main after PR #37 and PR #39. The repository contains later RUN31–RUN52 work and a RUN51 project-status audit.
2. The Android app is a single Gradle module (`:app`) using Kotlin/Compose. Existing tests are JVM unit tests; Android CI runs unit tests and assembles debug and optimized release APKs.
3. The portable C99 core has a separate CMake build and GCC/Clang CI with AddressSanitizer and UndefinedBehaviorSanitizer enabled. It is not currently connected to the Android Gradle build or runtime.
4. The C99 save format uses a 20-byte header and fixed 24-byte records. Deserialization checks magic/version, count, payload length, exact total length, CRC, duplicate/out-of-range indices, nonzero generations, and reserved record bits before mutating the destination world.
5. Existing portable-core tests cover basic handles/capacity, saturating arithmetic, round-trip serialization, checksum corruption atomicity, malformed header, and invalid arguments. Coverage for individual malformed record and boundary cases can be stronger.
6. The app and portable core must remain distinct until an ABI, ownership, threading, lifecycle, and benchmark-backed integration plan exists.
7. The repository contains large historical/extracted content and binary assets. No cleanup is safe from a shallow tree listing; preserve all until hash/provenance/reference analysis is complete.
8. The Android UI's initial MCP log incorrectly claimed all 16 local tools were initialized, while the registry and test suite confirm only 7 have concrete handlers and 9 are planned. RUN53 corrects the status text and exposes a shared summary so the UI and action log report the same 7/16 state.
9. MCP scene spawning used a timestamp modulo 999 for IDs and appended without a hard capacity, allowing identifier collisions and unbounded scene growth. RUN53 introduces collision-checked monotonic IDs, a 256-entity cap for append/group operations, and explicit rejection when the scene is full.
10. RUN52 AABB geometry was merged via PR #32. Its GCC/Clang portable-core CI and Android CI passed; the implementation is now part of main.
11. Shooter, turret, and enemy fire paths appended projectiles to a mutable list without an explicit maximum. RUN53 now caps live projectiles at 128 and drops additional spawns at the cap; a regression test checks near-cap and full-cap behavior.
12. Event rules and wizard-game metadata were persisted as unbounded lists, and IDs used timestamp-only/modulo schemes. RUN53 adds shared normalization limits (64 records each), string/numeric bounds, bounded JSON reads/writes, collision-resistant IDs, and a settings update CAS loop that performs persistence/side effects only after state commit. Event rules and wizard games are newest-first so capacity trimming preserves recent entries.

## Initial patch

Add focused C regression tests for:
- insufficient serialization buffer and output-size reset;
- exact-size/trailing-byte enforcement;
- payload/count mismatch and excessive entity count;
- duplicate entity indices;
- zero generation and nonzero reserved record field;
- atomicity: malformed input must not alter a previously valid world.

No public API, serialized format, runtime behavior, dependency, or Gradle module changes are intended in this slice.

## Validation

- Portable-core CI is configured to compile with GCC and Clang, warnings enabled, and address/undefined sanitizers.
- This patch must be accepted only after both CI matrix jobs pass.
- Android source/build is unchanged by this patch; Android CI remains a separate integration gate.
- No physical-device, browser, APK-size, or runtime performance claim is made by this source-only audit.

## Deferred work

- Review current open PRs and branch diffs, especially the Android hardening candidate.
- Reconcile stale README status with RUN51 mainline.
- Inspect full Android and portable-core source, dependency graph, archive manifest, asset references, and deployment configuration.
- Do not merge candidate branches or delete archives/assets during this slice.

## Current-main revalidation note

This branch was ported onto `main` after RUN52 exact-size save serialization/AABB property coverage (PR #37) and the opt-in RUN54 broad-phase research benchmark (PR #39). Its portable-core test additions preserve the current `aabb_properties()` coverage and now test the exact required save buffer size plus one-byte-short rejection. The original stale branch is not used as the merge base.
