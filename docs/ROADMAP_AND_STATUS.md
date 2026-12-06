# Roadmap and Live Repository Status

**Last verified:** 7 December 2026 (Asia/Jakarta)  
**Repository:** bowoheru37-crypto/MungilEngine  
**Code baseline:** PR #133 merged at 153aab3083065f9a1efc208ec95855999e0a2dfa  
**Repository hygiene:** seven category documents consolidated; 85 fully merged branch refs retired; 128 branch refs remain.

This document supersedes historical status snapshots. Use GitHub's live PR, issue, branch and workflow pages for any later state change.

## 1. Verified current baseline

- PR #133 is merged into main at 153aab3083065f9a1efc208ec95855999e0a2dfa. Subsequent maintenance commits consolidate documentation and add guarded branch-pruning tooling.
- Merged scope: bounded ZIP asset intake, selection and previews, GLB inspection/preview, media previews, individual asset download and deterministic selected-asset ZIP export.
- The PR's documented exact-head evidence includes Web Node 22/24 (186/186 tests each), type-check, production build, security/static scans, CodeQL language scans, Android optimized build, GLES3 API 36 instrumentation and Dependency Review.
- Browser/WebView smoke testing, physical low-memory Android profiling, backend storage and Android-native ZIP intake remain separate validation items.
- Main branch protection is reported as disabled (protected=false). No protection setting has been modified in this cleanup.
- Repository cleanup retired 38 ancestor-merged branches and 47 exact squash-merged PR head branches. All seven open PR head refs and the PR #137 base ref were retained. Remaining diverged/uncertain branches were not force-deleted.
- The repository has independent Web, Android and Portable Core workflows. The portable C99 core is not yet wired into the Android application runtime.

## 2. Open pull requests

The live GitHub API showed seven open PRs at this baseline (refresh before any merge/deletion):

| PR | Head branch | Scope | Current handling |
|---:|---|---|---|
| #137 | fix/cross-engine-project-iso-analyzer | Bounded cross-engine project and console ISO analysis | Draft; keep branch. Its base is feat/asset-workshop-zip-3d-preview, which is merged to main but still required as the open PR's base ref. Retarget/rebase before retiring that base branch. |
| #131 | feat/unified-generation-contract-v1 | Provider-neutral prompt-to-generation contracts | Draft/partial; keep until merged or closed |
| #130 | fix/p0-production-api-auth-fail-closed | Fail-closed production API authentication | Security-critical; resolve all current CodeQL findings and exact-head checks before merge |
| #129 | fix/prompt-unicode-codepoint-bounds | Unicode code-point prompt bounds | Draft; synchronize with main and rerun exact-head tests |
| #128 | fix/audio-bytecode-input-bounds | Audio/bytecode parser input bounds | Draft; synchronize with main and rerun exact-head tests |
| #127 | feat/vercel-backend-provider | Vercel backend adapter/provider configuration | Keep until deployment configuration and source verification are complete |
| #126 | fix/backend-inflight-resource-guards | Per-process pre-parse concurrency guard | Keep until synchronized/merged; does not replace distributed rate limiting or DDoS controls |

Do not delete an open PR head or base branch, even if a related commit has reached main. PR #137 still references the merged #133 feature branch as its base.

## 3. Ordered work plan

### P0 — repository/security governance

1. Reconcile active branch/PR references, including PR #137's base.
2. Remediate and verify PR #130's security findings. Ensure production auth is fail-closed at the actual deployment boundary.
3. Configure gateway/edge identity, distributed rate limiting, request budgets, provider spend quotas and abuse monitoring.
4. Enable main branch protection and required status checks through repository administration. Current metadata says it is not protected.
5. Synchronize PR #126 and #127 and distinguish per-process controls from distributed protections.

### P1 — canonical contracts and import pipeline

1. Continue Issue #113 cross-platform canonical contracts and conformance fixtures.
2. Continue Issue #114 typed language/IR semantics and fuzz/property coverage.
3. Continue MCP Issue #121 protocol conformance and Issue #123 schema/catalog parity.
4. Rebase PR #128 and #129 on current main; verify exact-head tests before merge.
5. Rebase PR #131 after P0 prerequisites; complete provider execution, artifact digest verification, cancellation and cross-platform conformance.
6. Retarget PR #137 to main (or merge its base commit to main then recreate PR base) before deleting the merged Asset Workshop branch.

### P2 — runtime acceptance

1. Run browser/WebView ZIP import, GLB preview, media preview, context-loss and deterministic export round-trip.
2. Run physical low-memory Android profiling for asset decode, memory, GLB rendering, audio, thermal behavior, ANR and sustained frame pacing.
3. Continue GLES3/WebGL2 parity, texture-backed materials, shader lifecycle and GPU resource restoration.
4. Complete persistent streaming audio mixer only with ring-buffer, sample-clock, focus/route, cancellation and underrun evidence.
5. Add importer-specific fuzz/property suites for archives, GLB/project formats and Android SAF.

### P3 — product workflow

1. Integrate project/scene/asset contracts through one canonical workflow.
2. Expand game-design, character identity/rig, scene/map/level and gameplay-generation contracts.
3. Preserve deterministic offline fallback and explicit user approval for AI proposals.
4. Add validated cross-engine project interchange only after PR #137 and additional project-format tests pass.

## 4. Release blockers and non-claims

- No full renderer parity claim across Android and Web.
- No console SDK/devkit certification claim.
- No claim that arbitrary ISO/ROM/project archives can be assembled/deassembled safely or legally; format support, vendor encryption and license boundaries are separate.
- No physical itel A70 thermal/FPS soak evidence recorded in the current cleanup.
- No evidence of a persistent sample-accurate/spatial audio mixer.
- No guarantee that process-local API throttling blocks volumetric or distributed attacks.
- No absolute zero-crash, zero-OOM or zero-vulnerability guarantee.

## 5. Milestone chronology (short form)

| Period | Consolidated result |
|---|---|
| Early prototype / V6 | Canvas game prototype and early save compatibility |
| RUN31–39 | Prompt analysis, local provider adapters, renderer/input/physics separation, audio/simulation allocation and lifecycle hardening |
| RUN40–54 | Archive provenance and import audit, portable C99 core, collision/save hardening, broadphase and fuzz foundations |
| RUN55–66 | Android network/CI cleanup, bytecode and typed .mg foundations, local AI and offline 3D knowledge |
| RUN73–80 | Renderer contracts, CPU mesh import, GLB/humanoid work, GLES3 partial backend, bounded scene and geometry work |
| P9 and PR #133 | Explicit prompt-to-generation adapters; safe ZIP Asset Workshop and on-demand 3D preview merged |

Historical run numbers are retained as provenance, not as separate current roadmaps.


## 6. Repository audit addendum — 7 December 2026 (Asia/Jakarta)

**Verified main HEAD:** `3581f5dd6c8bbd7e5bf1aa6c8d4e452cd3c2386b` (merge of PR #141).  
**Latest exact-main CI observed:** Mungil Web & TypeScript CI — success; MUNGIL Android CI — success.

### Merged since the older baseline

- PR #139: Game/Assets Library dashboard and Web Binary/WASM inspection UI.
- PR #140: bounded Web Binary pattern search using strict hex parsing and linear-time KMP.
- PR #141: fail-closed backend token policy, bounded request/rate/concurrency controls, inert imported HTML handling, bounded analysis inputs and WebAssembly validation-only inspection.
- PR #142: local project deletion and transactional selected-asset deletion.

These implementations are part of main and must be extended rather than recreated.

### Live open pull-request inventory

| PR | Scope | Audit disposition |
|---:|---|---|
| #143 | Meta/Muse Wonder prompt director and provider routing | Open; verify latest exact-head CI, backend route coverage and provider execution claims before merge |
| #138 | Backend security hardening | Open; overlaps security work merged in #141; contains reported CodeQL high-severity findings on its own head. Do not merge without alert-by-alert review and comparison against main |
| #137 | Cross-engine project and ISO analyzer | Draft; stacked on the Asset Workshop branch. Retarget/rebase only after preserving dependency history |
| #131 | Canonical prompt-to-generation contracts | Draft; partial contract foundation, not end-to-end generation |
| #130 | Fail-closed API authentication | Open; security scope overlaps newer merged mainline hardening; reconcile before closing or merging |
| #129 | Unicode prompt bounds | Open; inspect whether the fix is already present in main before deciding disposition |
| #128 | Audio/bytecode parser bounds | Open; inspect current main for equivalent fixes and require exact-head CI |
| #127 | Vercel backend/provider configuration | Open; verify route/configuration overlap with #143 before merge |
| #126 | Pre-parse concurrency guards | Open; compare against controls merged in #141; process-local controls do not establish distributed quotas |

### Verified implementation boundaries

- `src/engine/mcpRouter.ts` on main already validates tool arguments against the advertised schemas, rejects non-finite numeric values, checks bounded JSON data and enforces output limits. Issue #123 therefore requires a remaining-gap audit and status reconciliation, not a duplicate schema validator.
- `src/engine/mungilLang.ts` already contains a bounded lexer/parser, typed AST foundation, capability checks, deterministic Typed IR, constant folding/DCE, a reference evaluator and MBIN2 lowering. The language remains partial; module imports/name resolution, broader types, stronger control-flow/resource proofs, fuzzing and a WebAssembly backend remain follow-up work.
- `src/engine/serverSafety.ts` and `server.ts` contain server-side token validation, bounded body sizes, concurrency gates, rate-limit stores and timeout/resource controls. Their process-local scope is not distributed abuse protection.
- `src/engine/generationContracts.ts` was not found at the expected path on main during this audit; PR #131 must be inspected by its branch path and compared with the current source tree before it is treated as merged or canonical.

### Remaining blockers and verification

- No change was made to main branch protection.
- Main Web/TypeScript and Android CI passed on the exact main HEAD above. This does not establish physical Android performance, browser/WebView acceptance, distributed quota enforcement or live Meta provider inference.
- PR #143 has a Vercel deployment-quota failure recorded in its discussion; a later Vercel bot update reported preview deployments ready, but that is not proof of all API routes or live provider inference.
- Security alert annotations for PR #138 were not independently available in this audit. Keep the alert-level review as a release gate.
- Do not merge, close, or delete branches solely because their scope appears similar. Compare exact diffs and dependency ancestry first.
