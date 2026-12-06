# Repository Maintenance and Branch Hygiene

## 1. Cleanup result and scope

The documentation set has been reorganized into seven canonical category documents and one index. Historical RUN reports, overlapping audits, duplicate roadmaps and old project notes were merged or summarized by subject; the old source paths remain recoverable from Git history. The AI Studio reference Markdown files were treated as documentation and consolidated into the canonical references; runtime HTML, images, JSON setup data, GLB files, source code and test fixtures remain separate.

The cleanup intentionally does not delete code, tests, CI workflows, model/evaluation JSON, tool scripts, TSV manifests, HTML demos, images, GLB or other assets as part of the documentation migration. Those require separate runtime-reference, provenance, licensing and content-hash checks.

## 2. Safe branch retirement policy

A branch can be retired only when all conditions hold:

1. Its complete head commit is an ancestor of current origin/main, or it exactly matches the head SHA of a PR merged into main (including squash merges).
2. No open PR uses it as a head or base branch.
3. No release, deployment, workflow, scheduled job or recovery procedure references it.
4. Any backup branch is deliberately approved for retirement; backup/pre-cleanup refs are restore points, not ordinary feature branches.
5. The current main SHA is re-fetched immediately before deletion.
6. Remote deletion is a normal delete, never force-push or history rewrite.

An open PR's base branch must be preserved even if the base commit itself has already merged to main. PR #137 currently uses feat/asset-workshop-zip-3d-preview as its base; retarget/rebase PR #137 to main before retiring that branch.

## 3. Safe local cleanup script

The repository helper scripts/prune-merged-branches.sh is intentionally dry-run by default. It checks direct commit ancestry and exact head-SHA matches from merged PRs targeting main, while protecting open PR head/base references. Before each deletion it refreshes main and the branch and repeats the open-PR check.

From a local clone with GitHub CLI authenticated:

    git clone https://github.com/bowoheru37-crypto/MungilEngine.git
    cd MungilEngine
    gh auth status
    bash scripts/prune-merged-branches.sh
    bash scripts/prune-merged-branches.sh --delete

Use the optional --include-backups flag only after deciding that pre-cleanup restore refs are no longer needed:

    bash scripts/prune-merged-branches.sh --include-backups
    bash scripts/prune-merged-branches.sh --include-backups --delete

The script does not force-delete non-ancestor branches and keeps main plus every branch referenced by an open PR. It cannot decide whether unmerged unique work should be discarded.

## 4. Current repository facts

At the 7 December 2026 cleanup:

- Engine-code baseline: PR #133 merged at 153aab3083065f9a1efc208ec95855999e0a2dfa; later commits in this maintenance pass are documentation and repository-hygiene changes.
- Initial branch refs: 213. Deleted: 38 refs whose tips were ancestors of main, plus 47 refs whose tips exactly matched the head SHA of merged PRs targeting main.
- Remaining branch refs after verification: 128. No force deletion or history rewrite was used.
- Seven PRs remained open. All seven head branches and the PR #137 base branch `feat/asset-workshop-zip-3d-preview` were verified present after pruning.
- Diverged branches and backup refs not proven integrated were retained; they were not deleted merely because their names looked old or similar.
- Main was reported protected=false; configure protection and required checks in repository administration.
- The direct GitHub connector does not expose a branch-delete action. A one-time Actions workflow executed the checked-in helper with `contents: write`; that temporary workflow was removed after completion.

## 5. File and asset deletion rules

- Preserve active source, tests, manifests, lockfiles, workflow files and referenced public assets.
- Preserve JSONL model-evaluation fixtures and model catalogs; these are test/data inputs, not narrative documents.
- Preserve tools/research shell/Python tools and TSV manifests; only duplicate narrative history was consolidated.
- Ten legacy Markdown reference files under `public/assets/aistudio/` were retired as documentation and consolidated into the category references. Preserve public HTML demos, images, JSON setup data and GLB/runtime assets pending separate usage/provenance review.
- Do not treat old status claims, copied source archives or identical hashes as sufficient deletion proof.
- Any future asset retirement must record canonical path, content hash, provenance/license, reference scan and regression evidence.

## 6. Consolidated source-document map

| Prior material | New canonical destination |
|---|---|
| Master documentation, integration contract and migration plan | ARCHITECTURE.md and ENGINE_TECHNICAL_CONTRACTS.md |
| Development roadmap, RUN delivery plans and project status snapshots | ROADMAP_AND_STATUS.md |
| Quality governance, Android validation, Gradle policy and MCP validation | DEVELOPMENT_AND_QUALITY.md |
| Asset quality, humanoid generator, NPC/movement, P9 and multimedia generators | FEATURES_AND_ASSETS.md |
| Bytecode, portable core, math, scene3D, geometry, renderer, mesh and WASM docs | ENGINE_TECHNICAL_CONTRACTS.md |
| Engine comparison, Godot audit, archive audits, AiStudio and legacy AIDE references | RESEARCH_AND_PROVENANCE.md |
| RUN35–39 performance/audio notes and RUN55–63 security/fuzz work | DEVELOPMENT_AND_QUALITY.md and RESEARCH_AND_PROVENANCE.md |
| RUN73–87 renderer, mesh, NPC, audio and device-adaptation plans | ARCHITECTURE.md, FEATURES_AND_ASSETS.md and ROADMAP_AND_STATUS.md |
| Asset Workshop ZIP/3D-preview delivery | FEATURES_AND_ASSETS.md and ROADMAP_AND_STATUS.md |
| Research-run Markdown history | RESEARCH_AND_PROVENANCE.md |
