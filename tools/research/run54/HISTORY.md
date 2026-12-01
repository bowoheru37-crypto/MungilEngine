# RUN54 History

## 2026-12-01
- Created isolated branch `research/run54-external-reference-audit` from main.
- Audited repository metadata and LICENSE files for a selected shortlist of rendering, editor, AI, physics, storage, security and media projects.
- Marked connector lookup failures as pending rather than interpreting them as nonexistent repositories.
- Recorded source-stream boundaries: RUN32 web/Studio, Android/native and portable C99 remain separate.
- Identified open PR #34 and PR #35 as separate review gates; observed their Android and GCC/Clang CI checks completed successfully.
- Confirmed PR #35 contains exact-size serialization logic and one-byte-short regression coverage; mainline still has the earlier max-capacity check.
- No upstream code copied, no dependencies added, no existing branches merged, no archives deleted, and no device/browser benchmark claimed.
- Compared open PR branches with current main: PR #35 is 2 commits ahead / 2 behind; PR #34 is 17 ahead / 2 behind. Their earlier successful CI results do not replace the required fresh CI run after branch synchronization.

- 2026-12-01 follow-up: PR #37 merged exact-size save serialization and AABB property tests after GCC, Clang and Android CI passed.
- RUN54 benchmark PR #38 was superseded and closed after a literal newline typo was found in its benchmark source; PR #39 is the corrected port onto latest main and explicitly compiles/runs the opt-in benchmark under GCC/Clang sanitizer CI.
- PR #34 remains a separate draft and is 17 commits ahead / 3 behind current main; prior green checks predate synchronization and do not authorize merge.
