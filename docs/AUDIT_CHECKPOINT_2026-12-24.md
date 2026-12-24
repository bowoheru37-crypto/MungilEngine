# MungilEngine repository audit — 24 December 2026

## Scope and source of truth

Repository: https://github.com/bowoheru37-crypto/MungilEngine

Canonical branch: `main`

Audited main SHA: `7d07c3e4cac1f72b4c8a4de10e2f14c19db3924b`

This checkpoint records GitHub branch/PR/commit inspection, file-level comparisons, workflow jobs, and documentation review. It does not claim a fresh full AST/jscpd scan, a local full build/test suite, physical-device testing, or production configuration validation.

## Branch reconciliation performed

- PR #679 branch `fix/comfyui-cancel-and-validation-2026-12-24` was advanced to current main with merge commit `5bd1a7c00b82916bec6a8c6728be9ec0f50fb424`. Its three intended files were retained. GitHub compare reports 4 commits ahead and 0 behind main.
- PR #680 branch `docs/audit-sync-2026-12-24` was advanced to current main with merge commit `970737e196f70d00b53d0f42fa17bb189c7aaddd`. Its seven documentation files were retained. GitHub compare reports 8 commits ahead and 0 behind main.
- PR #677 was not rewritten or merged. It remains 132 commits ahead and 3 behind main; 21 paths overlap with the three mainline commits and require semantic reconciliation.
- No PR was merged to main. No branch or issue was deleted/closed.

## Current GitHub inventory

- Open PRs: 3 — #677, #679 and #680. All remain Draft.
- Open issues: 13 — #106, #110, #113, #114, #121, #134, #183, #265, #328, #353, #382, #445 and #670.
- Default branch: `main`.

## Mainline CI evidence

Canonical main: `7d07c3e4cac1f72b4c8a4de10e2f14c19db3924b`.

| Workflow | Run | Result |
|---|---:|---|
| Web & TypeScript CI | [51534441868](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51534441868) | FAIL — frozen Bun install on Node 22/24/26 |
| Cloud Run image build/smoke | [51534441895](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51534441895) | FAIL — Docker build stops at frozen Bun install |
| Android CI | [51534441916](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51534441916) | Workflow success; Android build, instrumentation and API 21 jobs skipped by path classification |
| GitHub Pages | [51534439979](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51534439979) | PASS |
| Gradle dependency submission | [51534439724](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51534439724) | PASS |

### Confirmed lockfile mismatch

The current `package.json` no longer declares `@lmstudio/sdk`, while the root workspace dependency list in `bun.lock` still includes it. The manifest also includes the `glob: 14.0.9` override. Bun 1.4.5 rejects the frozen install and explicitly reports that package overrides changed since the lockfile was saved. Consequently, unit tests, type-check, production build and Cloud Run container smoke do not run. Regenerate `bun.lock` using pinned Bun 1.4.5 against the exact current manifest and review the dependency graph. Do not re-add the retired SDK, remove the override, or disable `--frozen-lockfile` to conceal the mismatch.

## PR status

### #677 — runtime/shared-helper consolidation

**HOLD / DRAFT.** Current head `07235c0722d1449b94910e6a940e9fbf78f24fb2`; 132 commits ahead and 3 behind main, merge state dirty. Twenty-one paths changed on both main and the PR branch, including package manifest, inspector/media UI, asset intake/staging, generation contracts, image/audio/video generation, prompt templates, provider vault, runtime core, server safety, storage, Upstash stores and blueprint adapter. Resolve each path semantically; do not select either side wholesale. Previous focused tests and clone scan are stale relative to this exact head. Fresh semantic/AST scan, regression suite, build and exact-head CI remain outstanding.

### #679 — ComfyUI accepted-job cancellation

**HOLD / DRAFT.** Current head `5bd1a7c00b82916bec6a8c6728be9ec0f50fb424`, containing current main plus the three PR files. Web run [51537505039](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51537505039) fails during frozen Bun install for Node 22/24/26. Cloud Run run [51537504975](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51537504975) fails at image build for the same reason. Android run [51537505000](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51537505000) passes the scope classifier; Android build, instrumentation and API 21 jobs are skipped because this PR changes no Android paths. CodeQL and Dependency Review pass. The mocked cancellation test exists but is not executed while dependency installation is blocked.

### #680 — documentation status synchronization

**HOLD / DRAFT.** Current head `970737e196f70d00b53d0f42fa17bb189c7aaddd`; GitHub compare reports 8 commits ahead and 0 behind main. Web run [51537993825](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51537993825) was queued when this checkpoint was prepared; Android workflow [51537993842](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51537993842) completed successfully, subject to path-based skip behavior. This PR is the canonical owner for live status and audit narrative; other documents should link here rather than duplicate inventories.

## Open issue register

#110 remains the production security/release blocker. #670 still lacks completed on-device llama.cpp inference and physical-device acceptance. #113/#114/#121/#265 retain engine-contract, typed-language, MCP and portability work. #328 asset I/O, #382 generator quality, #353 Android toolchain, #183 local-provider parity, #445 AI Studio provenance, and #106/#134 governance/import work remain open. Follow each issue's live acceptance criteria.

## Required next actions

1. Regenerate `bun.lock` using pinned Bun 1.4.5 from the current manifest, review resolved dependencies, and rerun exact-head Web/TypeScript and Cloud Run image/smoke checks.
2. Reconcile all 21 overlapping #677 paths with semantic three-way review; preserve current-main features and proven #677 consolidation changes.
3. Run a fresh exact-head semantic/AST scan and focused regression tests after #677 reconciliation.
4. Complete exact-head Web, applicable Android/API 21/instrumentation, CodeQL/Dependency Review and Cloud Run checks for each source PR.
5. Reconcile #677's unique maintenance audit into this canonical documentation owner without duplicating live status.
6. Keep production on HOLD until #110 and all release/platform acceptance gates have verified evidence.

## Disposition

**PRODUCTION: HOLD.** Branch reconciliation was performed only for #679 and #680. No PR was merged to main, no production deployment or secret change was made, and no branch or issue was deleted/closed.
