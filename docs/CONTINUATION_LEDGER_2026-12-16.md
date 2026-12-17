# MungilEngine Continuation Ledger — 17 December 2026 (post-merge)

**Repository:** `bowoheru37-crypto/MungilEngine`  
**Canonical branch:** `main`  
**Source checkpoint before documentation refresh:** `9ad93fdfa93c848c2cebdb9c765fefecbe5c884d`  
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
| #431 | Open, ready for review; exact-head checks pending | `85a1a342ec3ccc18cb441878040f0c0c57c3c89d` | Focused canonical Asset Registry path normalization/collision hardening; no new registry or UI owner. Merge only after exact-head Web/CodeQL/Dependency Review/Cloud Run checks pass. |

## Open issue checkpoint

12 open issues: #106, #110, #113, #114, #121, #134, #183, #265, #328, #353, #382 and #386. Issue #425 was closed as completed after scope and source reconciliation.

- #110 remains the production security blocker: OAuth state/code/token/session/revocation/signing-key records remain process-local; production identity, CSRF, tenant/project authorization, shared storage and deployment evidence remain incomplete.
- #183: Web LM Studio SDK/Zod path is removed and guarded; Web REST/SSE capability parity is not implemented; Android Kotlin HTTP integration is separate and needs acceptance.
- #265: API 21 is the product target, but current main Gradle minSdk is 24; Firebase App Check 20.0.0 requires API 24. No downgrade without feature-preserving validation.
- #425: Web Project active, Android separate; main contains both platform trees.
- Other issues remain partially implemented; follow the canonical roadmap and audit matrix. Do not close issues merely to reduce counts.

## Exact verification snapshot

- Main HEAD after PR #429 merge: `ed5765e8b39ce8bc905081f1a363b6dcde8f12f3`.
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
2. Reconcile PR #426 against current main; retain only genuinely missing, narrowly testable changes.
3. Resolve #265 API 21 through full dependency/AAR/API audit and a feature-preserving architecture.
4. Continue #113/#114/#121/#134/#183/#328/#353/#382/#386 in dependency order.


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
