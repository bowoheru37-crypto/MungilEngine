# RUN54 History

## 2026-12-01
- Created isolated external-reference audit branch and draft PR #36.
- Ported exact-size serialization and AABB property tests from the diverged PR #35 onto current main in PR #37; fresh Portable Core CI reported success, Android CI still running at last check.
- Built a research-only broad-phase benchmark and validated it locally with GCC C99 warnings plus ASan/UBSan.
- Benchmark compares sweep-and-prune X-axis candidates with a fixed 64x64 uniform grid across sparse, clustered, dense and large-spanning deterministic distributions.
- No broad-phase algorithm was promoted into production runtime; no Android device benchmark was claimed.
- Opened draft PR #37 for the RUN52 exact-size serialization/property-test port; GCC and Clang checks passed, Android CI remained in progress at the latest check.
- Opened draft PR #38 for the RUN54 benchmark harness; GCC and Clang checks passed, Android CI and dependency submission remained in progress at the latest check.
- PR #35 remains open but its exact-size work is superseded by the current-main port in PR #37; PR #34 remains an older, divergent RUN53 branch requiring synchronization and fresh CI.

- PR #39 merged the research-only broad-phase benchmark after GCC, Clang and Android checks passed; benchmark CI explicitly compiles and runs the optional target with sanitizer instrumentation.
- PR #40's prior branch conflicted after PR #39 changed RUN54 history; documentation has been re-ported onto the updated mainline without dropping benchmark history.
