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
