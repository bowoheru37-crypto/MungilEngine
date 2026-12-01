# RUN54 History

## 2026-12-01
- Created isolated external-reference audit branch and draft PR #36.
- Ported exact-size serialization and AABB property tests from the diverged PR #35 onto current main in PR #37; fresh Portable Core CI reported success, Android CI still running at last check.
- Built a research-only broad-phase benchmark and validated it locally with GCC C99 warnings plus ASan/UBSan.
- Benchmark compares sweep-and-prune X-axis candidates with a fixed 64x64 uniform grid across sparse, clustered, dense and large-spanning deterministic distributions.
- No broad-phase algorithm was promoted into production runtime; no Android device benchmark was claimed.
