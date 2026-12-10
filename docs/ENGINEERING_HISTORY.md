# Engineering History and Decisions

This file replaces several overlapping dated continuation-audit documents. It is a concise historical index, not a live status report. Current facts and checklist state are maintained only in [ROADMAP_AND_STATUS.md](ROADMAP_AND_STATUS.md). Original audit content remains available in Git history.

## 7 December 2026

- Established canonical repository ownership and safe branch-pruning policy.
- Preserved the distinction between source CI, production deployment, identity/security readiness and physical-device acceptance.
- Documented the Android runtime diagnostics design as local-only, bounded and privacy-preserving.
- Confirmed that historical branch refs and backup refs must not be deleted without ancestry/merged-PR evidence and open-PR checks.

## 8 December 2026

- Reconciled security, dependency, compiler, runtime, Android and deployment workstreams against current main.
- Retained explicit release blockers for browser identity, tenant authorization, distributed quotas, reproducible dependency resolution and physical-device profiling.
- Kept legacy bytecode and binary formats separate from MBIN2, MGC1, MPAK7, MNG1 and WebAssembly.
- Consolidated subsystem ownership around executable contracts and cross-target fixtures rather than broad code moves.

## 9 December 2026

- Reconciled the post-merge language, math, runtime and deployment baseline.
- Kept Android API 21 as a target rather than claiming support while the app minimum and runtime compatibility were unverified.
- Preserved the rule that a Vercel deployment marked READY is not equivalent to authenticated application health.

## 10 December 2026

- Mainline baseline at the time of the repository audit: `765df2d5e9b3e4007c490aa6e0a8f002deafa47b`.
- Production readiness hardening was developed in PR #314; exact-head CI was still partly cancelled/in progress and real Vercel/Upstash verification remained blocked by missing credentials.
- PR #307 merged to main at `d7c7e452fad5588531ff975c8ca0c04409eac91e`; `minSdk 21` is active and exact API 21 debug/minified-release emulator checks passed. Physical low-end device profiling remains outstanding.
- Provider PR #287 contained the Brave Search implementation from #285 plus Pollinations work; #283/#284/#287 required environment-template and documentation reconciliation.
- The Zod 3.25.76 dependency path used by the LM Studio SDK remained affected by the tracked advisory. A forced Zod 4 override had broken runtime compatibility and was not reapplied.
- Repository inventory showed 307 branch refs. Safe-pruning automation existed, but no remote branch deletion was performed by the connected session.

## Durable decisions

- Git history is the historical archive; do not create new dated audit documents for every continuation.
- Keep one canonical roadmap/status and one canonical document per technical category.
- Preserve API 21 as the product target, but do not lower the mainline minimum until exact emulator and device acceptance succeeds.
- Do not claim a feature is implemented because it appears in a roadmap, provider catalog or environment template.
- Do not force dependency overrides that break vendor SDK runtime behavior.
- Do not change main branch protection as part of repository cleanup.
