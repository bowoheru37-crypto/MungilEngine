# MungilEngine Continuation Ledger — 17 December 2026 (post-merge)

**Repository:** `bowoheru37-crypto/MungilEngine`  
**Canonical branch:** `main`  
**Latest runtime/source checkpoint:** `9f59650f006ba788931b19183e1e3430a1483e52`  
**Checkpoint date:** 17 December 2026 (Asia/Jakarta)  
**Release disposition:** HOLD

## Resume here

1. Read `docs/ROADMAP_AND_STATUS.md` for the live summary.
2. Read the latest post-merge correction in `docs/CONTINUATION_AUDIT_2026-12-16.md`; older dated sections are retained as historical snapshots.
3. Confirm current main SHA and re-query PRs/issues/Actions before consequential operations.
4. Do not repeat already completed work or merge large integration branches wholesale.

## Product scope

- Web Project is the active product workstream; Android is separate.
- Current main contains both Web and Android source trees. Preserve the current main history.
- Share code only through versioned contracts and tests proving cross-target conformance.

## Open PR checkpoint

| PR | State | Head SHA | Action |
|---:|---|---|---|
| #330 | Open, Draft, non-mergeable | `ab0ad313377ebc1fcd6faab2cda858253d92dd6a` | Integration workspace only; extract unique tested changes, never bulk-merge. |
| #426 | **Closed — superseded, not merged** | `6d53ee59986c4c04fe4079db594d77c0d0f7eb22` | Complete tree comparison found no unique Web application/runtime source. Branch retained; residual docs/workflow/research differences not bulk-integrated. |
| #429 | **Merged** | `7e4444944b3accce23e162ca5ec7c3394a17e273` | Squash-merged to main as `ed5765e8b39ce8bc905081f1a363b6dcde8f12f3`. Exact-head Web CI and CodeQL/Dependency Review checks passed in run [49949162700](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/49949162700). |
| #431 | **Merged** | `00938604f2832ee865e6855ea84d2c5beb2d3b77` | Squash-merged as `9f59650f006ba788931b19183e1e3430a1483e52`. Asset Registry portability, Unicode/case collision protection and Asset Workshop conflict-policy integration; exact PR-head Web/CodeQL/Dependency Review/Gradle/Cloud Run image checks passed. IndexedDB persistence cases were skipped in Node. |
| #432 | **Merged** | `c77ec802d59eeb4097f801982a7758ebd6aba453` | Squash-merged as `0b8dcd7370b5d7055fdbfb2eff5a78b3dd542588`. Scope-aware required Android check reporting; Android jobs remain mandatory for Android-affecting changes and skip explicitly for Web-only changes. |

## Open issue checkpoint

12 open issues: #106, #110, #113, #114, #121, #134, #183, #265, #328, #353, #382 and #386. Issue #425 was closed as completed after scope and source reconciliation.

- #110 remains the production security blocker: OAuth state/code/token/session/revocation/signing-key records remain process-local; production identity, CSRF, tenant/project authorization, shared storage and deployment evidence remain incomplete.
- #183: Web LM Studio SDK/Zod path is removed and guarded; Web REST/SSE capability parity is not implemented; Android Kotlin HTTP integration is separate and needs acceptance.
- #265: API 21 is the product target, but current main Gradle minSdk is 24; Firebase App Check 20.0.0 requires API 24. No downgrade without feature-preserving validation.
- #425: Web Project active, Android separate; main contains both platform trees.
- Other issues remain partially implemented; follow the canonical roadmap and audit matrix. Do not close issues merely to reduce counts.

## Exact verification snapshot

- Current main HEAD after PR #431 merge: `9f59650f006ba788931b19183e1e3430a1483e52`.
- PR #429 exact head `7e4444944b3accce23e162ca5ec7c3394a17e273`: Web CI Node 22/24/26, tests, token tests, type-check, Firestore rules lint, production build, failover smoke, repository policy scan, static analysis, CodeQL (JS/TS, C/C++, Actions, Python) and Dependency Review all passed in run **49949162700**.
- No push-triggered workflow run was returned for the squash merge SHA at checkpoint time; do not claim a separate post-merge CI run. The PR checks validate the exact merged content SHA.
- PR #330 exact-head Web/Android/Cloud Run runs **48792652684**, **48792652693**, **48792652740** passed, but its API 21 result is not feature-equivalent to main because Firebase Android integration is absent on that branch.
- PR #426 exact-head Android **49875534118** and Web **49875534277** failed; Cloud Run image **49875534242** succeeded. Missing `app/google-services.json` blocks Android tests; Java/Kotlin CodeQL compile errors remain; API 21 was skipped.

## Platform / compatibility constraints

- Current main `app/build.gradle.kts`: `minSdk = 24`; do not change until complete API 21 dependency/AAR/API audit and feature-preserving validation.
- Preserve MBIN2 v2, Typed IR/WASM Host ABI v1, C99 ABI v1 and canonical engine contracts.
- Do not claim zero-GC, sustained 60 FPS on Itel A70, no-crash/no-ANR or physical-device certification without measured evidence.
- Do not introduce duplicate planners, compilers, VMs, registries, asset resolvers or runtime state owners.

## Next actions

1. P0: resolve #110 OAuth durable transactional storage, identity/session, CSRF, tenant/project authorization and production evidence. Do not reuse the run journal as an OAuth store.
2. Resolve #265 API 21 through full dependency/AAR/API audit and a feature-preserving architecture.
3. Continue #110 OAuth durable transactional storage/authorization; #183 provider capability parity; #113/#114/#121 contracts/language/MCP; #328 remaining asset I/O; #353 toolchain; #382/#386 generator acceptance; and #106 quality governance in dependency order.


## Latest continuation checkpoint — 17 December 2026, 14:51 Asia/Jakarta

- Canonical main SHA: `a92aad273f32c08f8805a07de344f0ea5aabc60d`.
- Exact-head main Web & TypeScript CI: run **49952556542**, success. Gradle dependency submission: **49952555409**, success. Pages build/deployment: **49952555678**, success.
- Open PRs: #330 and #426, both Draft/non-mergeable. No branch was merged, force-updated, or deleted in this checkpoint.
- Open issues: 13 (#106, #110, #113, #114, #121, #134, #183, #265, #328, #353, #382, #386, #425).
- #183 correction: Web SDK/Zod path is absent and guarded by `verify:no-zod`; Web REST/SSE parity and Android provider acceptance remain open.
- #265: Android `minSdk` remains 24; API 21 is not yet satisfied.
- #110: OAuth records remain process-local per source audit; production identity, authorization, CSRF, shared Redis and edge/billing evidence remain blockers.
- No production secrets, deployment configuration, Vercel settings, minSdk, branch rules, or runtime source code were changed by this documentation checkpoint.


## Continuation update — 17 December 2026, 15:00 Asia/Jakarta

- Web CI exact source checkpoint `9ad93fdfa93c848c2cebdb9c765fefecbe5c884d`: run **50004749842**, all eight jobs passed.
- PR #426 closed as superseded (not merged); full tree comparison found no unique application/runtime source not already in main. Branch retained.
- Issue #425 closed as completed; remaining distinct requirements continue under #110, #183 and #265, plus generator/quality issues.
- PR #431 exact head `85a1a342ec3ccc18cb441878040f0c0c57c3c89d`: 2 files changed; Dependency Review passed, Web CI/CodeQL/Cloud Run/Gradle checks were still running at audit time.
- Current open PRs: #330 and #431. Current open issues: #106, #110, #113, #114, #121, #134, #183, #265, #328, #353, #382 and #386.
- Continue P0 #110; do not attempt speculative production OAuth persistence or secret changes. The small #431 path-collision improvement is independent of the P0 security work.


## Post-merge checkpoint — 17 December 2026, 15:20 Asia/Jakarta

- Current main SHA: 9f59650f006ba788931b19183e1e3430a1483e52.
- PR #432 merged as 0b8dcd7370b5d7055fdbfb2eff5a78b3dd542588; exact PR-head CI run 50006732278 passed Web 22/24/26, CodeQL Actions/JS-TS/C-C++/Python and Dependency Review. Android scope run 50006732318 passed with the three Android build/test jobs correctly skipped for workflow-only changes. Gradle submission 50006701354 passed.
- PR #431 merged as 9f59650f006ba788931b19183e1e3430a1483e52; exact PR-head Web run 50007225515, Android scope run 50007225465, Gradle submission 50007214039 and Cloud Run image smoke 50007225458 passed. Actual Cloud Run deployment was skipped due absent configuration.
- PR #431 exact Node 22/24/26 tests passed; pure path/collision tests passed. IndexedDB persistence-specific cases are skipped in Node because IndexedDB is unavailable. Browser-backed persistence remains an explicit validation gap.
- Open PRs: #330 only. Open issues remain 12: #106, #110, #113, #114, #121, #134, #183, #265, #328, #353, #382 and #386.
- Main post-merge verification on code checkpoint 9f59650f006ba788931b19183e1e3430a1483e52: Web 50007634199 passed all jobs; Android scope 50007634145 passed with Android-specific jobs explicitly skipped; Gradle submission 50007633211 passed; Cloud Run image smoke 50007634212 passed (actual backup deployment skipped for missing production configuration); Pages 50007632838 passed.
- Release remains HOLD. No production secrets, Vercel settings, minSdk, branch rules or deployments were changed.



## PR #330 tree reconciliation — 17 December 2026 (latest main comparison)

- Recompared complete, non-truncated Git trees by blob path and object SHA after PR #431/#432 integration.
- Main has 690 tracked blobs; integration branch has 669. There are 311 differing blob paths: 206 modified, 42 branch-only and 63 main-only.
- Branch-only code includes retired LM Studio SDK adapters/tests (must not restore due current no-Zod dependency policy), a second glTF package resolver, a separate zeroGc runtime, an Autonomous Game Factory implementation with overlapping prompt-playable owners, and legacy Android source/test copies.
- Main-only files include newer Firebase/App Check integration, MungilServerHub/current Android UI, SoA/prepared register VM owners, production run journal, archive export, prompt templates and the no-Zod policy guard.
- No additional branch-only code was identified as independently merge-ready in this pass. Keep PR #330 Draft; do not bulk-merge, wholesale-rebase or delete it. Extract only uniquely useful behavior after owner/dependency/API review and exact-head validation on a fresh branch from latest main.
