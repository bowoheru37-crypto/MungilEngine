# Repository Maintenance and Branch Hygiene

## 1. Cleanup result and scope

The documentation set has been reorganized around one canonical document per category. Historical RUN reports, duplicate audits, overlapping roadmaps and old project notes were summarized into the maintained documents. The original text remains recoverable from Git history.

The cleanup intentionally does not delete code, tests, CI workflows, model/evaluation JSON, tool scripts, TSV manifests, HTML demos, images, GLB or other assets as part of the documentation migration. Those require separate runtime-reference, provenance, licensing and content-hash checks.

## 2. Safe branch retirement policy

A branch can be retired only when all conditions hold:

1. Its complete head commit is an ancestor of current origin/main (fully integrated).
2. No open PR uses it as a head or base branch.
3. No release, deployment, workflow, scheduled job or recovery procedure references it.
4. Any backup branch is deliberately approved for retirement; backup/pre-cleanup refs are restore points, not ordinary feature branches.
5. The current main SHA is re-fetched immediately before deletion.
6. Remote deletion is a normal delete, never force-push or history rewrite.

An open PR's base branch must be preserved even if the base commit itself has already merged to main. PR #137 currently uses feat/asset-workshop-zip-3d-preview as its base; retarget/rebase PR #137 to main before retiring that branch.

## 3. Safe local cleanup script

The repository helper scripts/prune-merged-branches.sh is intentionally dry-run by default. It checks merged ancestry and both open PR head/base references. Review its candidate list first.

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

At the 7 December 2026 audit:

- Main HEAD is 153aab3083065f9a1efc208ec95855999e0a2dfa.
- The branch API returned 213 branch refs over three pages.
- Seven PRs were open.
- Main was reported protected=false; configure protection and required checks in repository administration.
- The connected GitHub integration in this execution supports file/tree/commit/ref updates but does not expose a remote branch/ref deletion operation. Therefore branch pruning must be run with the checked-in script or GitHub CLI after the candidate list has been reviewed.

## 5. File and asset deletion rules

- Preserve active source, tests, manifests, lockfiles, workflow files and referenced public assets.
- Preserve JSONL model-evaluation fixtures and model catalogs; these are test/data inputs, not narrative documents.
- Preserve tools/research shell/Python tools and TSV manifests; only duplicate narrative history was consolidated.
- Preserve public HTML demos, images and JSON setup data pending separate usage/provenance review.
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
