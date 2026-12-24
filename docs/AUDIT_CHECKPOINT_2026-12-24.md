# MungilEngine repository audit — 24 December 2026

## Scope and source of truth

Repository: https://github.com/bowoheru37-crypto/MungilEngine

Canonical branch: `main`

Audited main SHA: `35d670ab8e85eff8f4c45212f7d506678f824678`

This report records a read-only audit of GitHub metadata, PR descriptions, workflow jobs/logs, README, roadmap, Actions history and repository Wiki source pages. It does not claim a full source-tree, full AST, runtime, production configuration or physical-device audit.

## Inventory

- Open PRs: 2 — #677 and #679.
- Open issues: 13 — #106, #110, #113, #114, #121, #134, #183, #265, #328, #353, #382, #445, #670.
- Default branch: main.

## CI evidence

- Android CI run 51396794585: success.
- Web & TypeScript CI run 51396794559: failure.
- Cloud Run backup run 51396794573: failure.
- GitHub Pages run 51396792145: success.
- Gradle dependency submission run 51396792906: success.

Web CI failure is at `bun ci` under Bun 1.4.5. Log reports that the frozen lockfile changed because package.json overrides changed since bun.lock was saved. The active package override is `glob: 14.0.9`. Web tests, type-check and production build were skipped. Cloud Run Docker build fails at `RUN bun install --frozen-lockfile` for the same reason; container start and HTTP smoke are skipped. CodeQL and Dependency Review jobs passed.

## PR assessment

### #677 — runtime/shared-helper consolidation

Draft, not merge-ready. Its own description reports that previous typecheck and 50 focused tests predate later branch changes; a full test attempt exited 137; build was not completed; semantic/AST scan is not current-head evidence. Require a fresh exact-head scan, candidate-by-candidate semantic classification, focused regression tests, and complete required checks. Do not merge based on clone percentages or syntactic similarity alone.

### #679 — ComfyUI accepted-job cancellation

Draft. Scope extends the existing image adapter with best-effort prompt-scoped interrupt and a mocked regression test. Exact-head CI, review and full validation are still required. Do not claim live ComfyUI hardware validation.

## Documentation reconciliation

A documentation-only branch was created from the audited main SHA. It updates:

- README checkpoint date and exact main/CI state.
- ROADMAP_AND_STATUS with a new authoritative live checkpoint while preserving prior snapshots as history.
- GITHUB_ACTIONS_HISTORY_AND_POLICY with run IDs, failure cause and corrective action.
- docs/wiki/Home checkpoint date.

The standalone GitHub Wiki repository was not independently verified. The repository-maintained `docs/wiki` source is the Wiki content inspected here.

## Required next actions

1. Regenerate `bun.lock` using pinned Bun 1.4.5 and the exact current package.json; review the dependency graph diff.
2. Preserve `--frozen-lockfile`; rerun frozen install, tests, typecheck/lint, build and Cloud Run image smoke.
3. Keep #677 draft until fresh exact-head semantic scan and all required checks pass.
4. Keep #679 draft until exact-head CI and review pass.
5. Continue #110 security and release acceptance, #670 on-device inference, #328 asset I/O, #353 toolchain, #382 generator quality, and remaining open issues according to existing acceptance criteria.
6. Only then update live status again with verified run/commit evidence.

## Disposition

**Production: HOLD.** No merge, deployment, production secret change, dependency/lockfile change, branch deletion or issue closure was performed in this audit.