# MUNGIL RUN56 — Foundation Stabilization Audit

**Date:** 1 December 2026 (UTC)  
**Repository:** https://github.com/bowoheru37-crypto/MungilEngine  
**Base:** `e44f478eff4e7e67db396d9de42c6bf3c442bbb5` (RUN54 mainline)  
**Branch:** `stabilization/run56-foundation-hardening`  
**Status:** Candidate branch; CI and review pending.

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

The candidate ports the reviewed RUN53 hardening from PR #42 onto a branch created from current RUN54 main:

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

## 4. Security and repository hygiene findings

- RUN55 introduces `base-config cleartextTrafficPermitted="true"`, which is platform-wide, not a private-host allowlist. Provider-side URL validation, HTTPS-only remote providers, redirect rejection and request bounds remain mandatory. This setting must not be treated as a narrow network permission.
- Repository contains large historical `archive-import/` trees and binary assets. No file or branch is deleted. Deduplication requires byte hashes, path/reference analysis, provenance and license review.
- Existing binary assets (including GLB and archives) are not assumed to be runtime dependencies merely because they are tracked.
- Do not change the existing save schema or public C ABI without versioned compatibility tests.

## 5. Validation status

| Check | Status |
|---|---|
| Existing PR #42 candidate CI | PASS on PR #42 head only |
| RUN56 branch Android JVM tests | PENDING |
| RUN56 branch debug/release assembly | PENDING |
| RUN56 branch GCC/Clang sanitizer tests | PENDING |
| Kotlin strict/static analysis | PENDING |
| Bytecode malformed-input/property tests | PENDING |
| Storage migration and corruption tests | PENDING |
| Network security review | PENDING |
| Physical Android / itel A70 | NOT RUN |
| Web/Studio source mirror verification | OUT OF SCOPE for this native repository pass |

No RUN56 CI success, physical-device benchmark, release signing, deployment, or archive cleanup is claimed by this report.
