# RUN49 History

## 2026-11-30 — 8×21 repository research and hardening

- Created branch `feature/run49-8x21-research-and-hardening` from RUN48. No existing branch or PR was overwritten.
- Reduced the research target from 10+5 to 5 recommended + 3 unusual candidates across 21 domains (168 candidate slots).
- Added `repositories-8x21.tsv` with tier and review status.
- Added `repositories-acquire.tsv` in the acquisition runner's expected `category|repository|ref|role` format. A consistency check found an extra compiler/VM category; constructor and VM were consolidated into one combined domain so the final inventory is exactly 21 domains and 168 rows.\n- Updated the acquisition runner to skip the TSV header row.
- Added `RESEARCH_AND_INTEGRATION_PLAN.md` with domain goals, candidate handling, license/security/footprint gates, memory/rendering constraints, references, acquisition procedure, and merge criteria.
- Ran initial GitHub repository searches for Spine, VFX, shader graphs, camera controllers, mocap, particle systems, procedural terrain, 2D physics, level design, visual programming, and interpreters. Search results varied in quality; some categories returned no useful result or noisy matches.
- The manifest is therefore a discovery shortlist, not a verified top-ranked list. All 168 entries still require canonical URL, availability, branch/SHA, license, maintenance, size, and fit checks.
- Added Android performance references for bitmap memory, rendering/jank, and performance measurement. Guidance is to downsample and bound bitmap work, cancel lifecycle-stale requests, account for native/graphics memory, and move long tasks off the UI thread.
- Reused RUN48 ZIP extraction hardening and adversarial tests; no archive extraction was executed in this environment.
- Reviewed the existing acquisition script contract. It supports shallow cloning and ZIP extraction when run locally with Git/Python/network, but does not pin immutable SHAs by default and must be used only after candidate vetting.

## Not executed

- No external repository clones or downloads.
- No ZIP files extracted.
- No Gradle tests/build/lint/static analysis.
- No dependency/license/SBOM audit of the 168 candidates.
- No Android emulator/device profiling or measured OOM/ANR/GC/leak validation.
- No claim that dead code, orphaned code, all crashes, or all leaks have been eliminated.

## Next run log template

For each operation record:
- Timestamp and branch.
- Repository URL, exact commit SHA, SPDX license, and accepted/rejected decision.
- Exact commands and exit status.
- ZIP archive path, extracted destination, file count, expanded bytes, and validation report.
- Tests and measured outcomes: startup, frame p50/p95/p99, allocations/frame, GC, Java/native/graphics memory, APK/AAB delta.
- Remaining issues, rollback commit, and follow-up owner.
