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

- Mainline baseline at the time of the repository audit: `765df2d5e9b3e4007c490aa6e0a8f002deafa47b`; API 21 PR #307 subsequently merged at `d7c7e45`.
- PR #314 merged to main as `53337b52c1ca0e367fbe85f9f68203ac594a315e` after all 18 exact-head GitHub checks passed. It adds fail-closed hosted readiness for Vercel/Cloud Run, including a regression test for missing `NODE_ENV`.
- PR #307 merged to main at `d7c7e452fad5588531ff975c8ca0c04409eac91e`; `minSdk 21` is active and exact API 21 debug/minified-release emulator checks passed. Physical low-end device profiling remains outstanding.
- Provider PR #287 contained the Brave Search implementation from #285 plus Pollinations work; #283/#284/#287 required environment-template and documentation reconciliation.
- The Zod 3.25.76 dependency path used by the LM Studio SDK remained affected by the tracked advisory. A forced Zod 4 override had broken runtime compatibility and was not reapplied.
- Vercel production and preview health requests returned Security Checkpoint 429. The three Vercel environment keys for the server token and Upstash REST URL/token were present but their values were empty. The production deployment after PR #314 reached READY; post-merge main CI checks passed. Direct health requests remained blocked by the Vercel Security Checkpoint 429.
- Repository inventory showed 307 branch refs. Safe-pruning automation existed, but no remote branch deletion was performed by the connected session.

## Durable decisions

- Git history is the historical archive; do not create new dated audit documents for every continuation.
- Keep one canonical roadmap/status and one canonical document per technical category.
- Preserve API 21 as the product target, but do not lower the mainline minimum until exact emulator and device acceptance succeeds.
- Do not claim a feature is implemented because it appears in a roadmap, provider catalog or environment template.
- Do not force dependency overrides that break vendor SDK runtime behavior.
- Do not change main branch protection as part of repository cleanup.

- PR #315 merged to main as `dfc5ca8781d698c42c3682fbef2ed2e64e5b6728`; it adds bounded overflow-safe i32 modular arithmetic, factorial and binomial helpers. The 4,096-step evaluator issue was fixed by splitting verification groups and adding modulus-1/operand-reduction fast paths. Exact-head GitHub checks passed, Vercel preview reached READY, and isolated sandbox tests/lint/build passed.

## Earlier mainline milestones (7–9 December 2026)

- PR #158 integrated image-generation provider foundations; PR #159 added the bounded Studio Lab VM and execution surface.
- PR #161 added the humanoid profile library; PR #162 corrected MCP protocol-version handling; PR #163 established metadata-only AssetRegistry cursor listing.
- PR #164 added the Base44 gateway foundation; PR #168 consolidated AI provider registry and PromptDirector work.
- PR #169 removed Android duplicate artifacts and introduced the merged-branch pruning workflow; PR #171 hardened trusted-proxy handling and rate limits.
- PR #184 expanded procedural 3D/rendering foundations; PR #185 corrected import specifiers; PR #187 added server-managed upstream spend ceilings.
- PR #254 added canonical-contract relational validation; PR #259 corrected legacy MCP initialize version counter-offers; PR #260 pinned Node 24.x runtime compatibility.
- PR #307 merged Android API 21 support; PR #314 merged hosted fail-closed readiness; PR #315 merged bounded i32 number-theory operations.

## Asset provenance and non-claims

- The Universal Animation Library (UAL) source archive was not present in the audited repository inputs. Generic Godot asset ZIPs are not evidence of UAL provenance or compatibility; do not claim UAL integration without the actual archive, manifest and license evidence.
- A flat-plane GLB fixture is not evidence of production character, skeletal-animation, material or environment import quality. Acceptance needs representative meshes, rigs, materials, animation clips and measured resource budgets.
- The 11-layer / 51-system architecture is a target roadmap, not a claim that all systems or 300+ modules are already implemented.

- PR #319 merged to main as `2eea949b55f16b85df0638d71267792f0ba7941c`; it aligned the Cloud Run image with Node 24 and switched the container to the validated `node server.ts` entrypoint. Exact-head GitHub checks passed, including Cloud Run image build/smoke; isolated Node 24.23.0 production-dependency validation passed after removing the transitive `tsx` binary.
