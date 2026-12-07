# Repository Maintenance and Branch Hygiene

## 1. Documentation consolidation

The maintained documentation is organized into seven canonical category files plus `docs/README.md`:

| Category | Canonical file |
|---|---|
| Architecture and subsystem ownership | `ARCHITECTURE.md` |
| Features, AI, gameplay and assets | `FEATURES_AND_ASSETS.md` |
| Language, bytecode, VM, formats and runtime contracts | `ENGINE_TECHNICAL_CONTRACTS.md` |
| Build, CI, security, testing and quality | `DEVELOPMENT_AND_QUALITY.md` |
| Current work, dependencies, acceptance and blockers | `ROADMAP_AND_STATUS.md` |
| External research, references and provenance | `RESEARCH_AND_PROVENANCE.md` |
| Repository cleanup, branch policy and migration map | `REPOSITORY_MAINTENANCE.md` |

Historical RUN reports, overlapping audits, duplicate roadmaps and old project notes are consolidated by subject. Git history preserves source history. Do not create another status snapshot or category document when an existing canonical file is suitable.

Keep machine-readable evaluation fixtures, model catalogs, manifests, source code, tests, build workflows and runtime assets distinct from narrative documentation. File similarity alone is not deletion evidence.

## 2. Safe branch retirement policy

A branch may be deleted only when all conditions hold:

1. Its complete head commit is an ancestor of freshly fetched `main`, or it exactly matches the head SHA of a PR merged into `main` (including squash merges).
2. No open PR uses it as a head or base branch.
3. No workflow, release, deployment, scheduled job, or recovery procedure references it.
4. Backup/pre-cleanup refs are explicitly approved for retirement; they are restore points, not ordinary feature branches.
5. The current main SHA and branch head are re-fetched immediately before deletion.
6. Deletion is a normal remote ref deletion, never force-push or history rewrite.

An open PR's base branch must be preserved even if its base commit is already merged. PR #137 currently uses `feat/asset-workshop-zip-3d-preview` as its base; retarget/rebase it before retiring that branch.

Never delete branches based on naming similarity, age, inactivity, or an assumption that a PR was merged. Protect all current open PR head/base refs.

## 3. Guarded pruning helper

The repository helper `scripts/prune-merged-branches.sh` is dry-run by default. It checks direct commit ancestry and exact head-SHA matches from merged PRs targeting main, while protecting open PR head/base references. It refreshes main and branch refs and repeats the open-PR check before deletion.

From a local clone with GitHub CLI authenticated:

```sh
git clone https://github.com/bowoheru37-crypto/MungilEngine.git
cd MungilEngine
gh auth status
bash scripts/prune-merged-branches.sh
bash scripts/prune-merged-branches.sh --delete
```

Optional backup retirement requires separate deliberate approval:

```sh
bash scripts/prune-merged-branches.sh --include-backups
bash scripts/prune-merged-branches.sh --include-backups --delete
```

The helper does not force-delete divergent branches and cannot decide whether unique unmerged work should be discarded. Review its dry-run output before using `--delete`.

## 4. Historical cleanup record

The prior cleanup recorded 213 branch refs at its start, deleting 38 ancestor-merged refs and 47 exact squash-merged PR head refs, leaving 128 refs at that time. Seven PRs were open at that historical checkpoint. These counts are historical and must not be represented as current.

The earlier cleanup preserved divergent branches and backup refs not proven integrated. Ten legacy Markdown reference files under `public/assets/aistudio/` were consolidated as documentation; public HTML demos, images, JSON setup data and GLB/runtime assets were retained pending independent usage, provenance and license review.

The previous maintenance report recorded `main` as unprotected. This maintenance process does not change branch protection or required checks.

## 5. Current audit — 7 December 2026, 16:40 WIB

- Verified main HEAD before this stabilization PR: `92124521d9e2aaca399c07344c685fe706119747` (PR #168 merged).
- Branch inventory: **162 refs** observed across two pages (100 + 62). `main` is one of those refs; the target of this cleanup is not yet one-branch-only.
- Open PRs at the latest check: #164 (draft Base44 integration), head `feat/base44-cloud-projects-scores`, and #169 (draft release-stabilization cleanup), head `chore/release-stabilization-2026-12-07`; both target `main`. Preserve both head branches while their PRs remain open.
- PR #168 was squash-merged. Its exact head `30df0d4dd1f7d183707e014ba34dca4214f9f093` on `feat/ai-prompt-provider-console-ready` is recorded by GitHub as the head of a merged PR targeting main. The compare endpoint reports divergence because squash merge does not preserve the original 51-commit ancestry; the exact merged-PR-head rule in the pruning helper is the relevant proof. No open PR currently references this branch. **This branch is eligible for deletion** after the maintainer rechecks the GitHub PR/branch page immediately before deletion.
- Other AI/prompt branches are not equivalent deletion candidates: `feat/ai-prompt-provider-console` and `feat/ai-prompt-provider-console-clean` each have commits not represented by the current main ancestry or the exact merged PR head. The Meta prompt-director, unified-generation-contract, unified-image-provider and asset-workshop branches also report divergence/unique commits. Preserve them until their unique diffs are reviewed and either ported or explicitly abandoned.
- Branches used by open PRs, including `feat/base44-cloud-projects-scores`, must remain. Backup refs are excluded by default and should only be retired after a separate restore-point decision.
- Six unreferenced duplicate Android files from `app/src/main/java/com/example/engine/` and its package-scoped duplicate test were removed on the stabilization candidate branch. Their unique palette-mapping coverage was moved into `app/src/test/java/ai/mungil/engine/GenerationContextTest.kt`. The app's canonical engine package remains `ai.mungil.engine`; the Android UI's `com.example.ui` namespace is not removed.
- A Git tree blob-SHA scan found **no byte-identical duplicate source-code files**. It found three exact-content groups, all asset/platform copies: the Android/Web hero-stage JPEG, the two adaptive-launcher XML variants, and the PWA Apple touch icon / 192px icon. These are retained pending usage-specific asset consolidation; equal hashes and repeated basenames alone are not a reason to remove platform resources.
- The candidate tree still has 18 repeated-basename groups. Several are intentional domain/platform boundaries, but the `ai.mungil.engine.legacy` namespace contains distinct older `BytecodeVm`, `EngineModels`, `GameSimulation`, `SoundEngine` and other implementations. The legacy bytecode VM is referenced by Studio Lab and test coverage. Do not remove this namespace wholesale; audit each class's consumers, serialization compatibility and behavior before migration.
- The branch-pruning helper was corrected to recompute each candidate's remote ref immediately before refresh/deletion. A manual GitHub Actions workflow, `.github/workflows/prune-merged-branches.yml`, was added with dry-run as the default and a separate explicit deletion opt-in. It excludes backup refs by default and protects open PR head/base refs.
- No remote branch was deleted in this pass: the connected GitHub actions do not expose a Git ref-delete operation, and the local runtime has no authenticated GitHub CLI. The exact merged PR #168 branch above is the only old branch positively identified as safe from the evidence checked here.
- GitHub reports `main.protected=false`; this setting was not modified. The release-stabilization candidate must pass its own exact-head CI before merge.

## 6. File and asset deletion rules

- Preserve active source, tests, manifests, lockfiles, workflows and referenced public assets.
- Preserve JSONL evaluation fixtures and model catalogs; they are data inputs, not duplicate narrative documents.
- Preserve research scripts, TSV manifests and reproducibility tooling unless independently proven redundant.
- Retire a runtime asset only after recording canonical path, content hash, provenance/license, reference scan and regression evidence.
- Do not treat identical hashes as proof that provenance, licensing or runtime ownership is identical.
- Delete stale docs only after their unique decisions and technical facts are migrated into the canonical category files.

## 7. Source-document migration map

| Prior material | Canonical destination |
|---|---|
| Master documentation, integration contract and migration plan | `ARCHITECTURE.md`, `ENGINE_TECHNICAL_CONTRACTS.md` |
| Development roadmaps, RUN delivery plans and status snapshots | `ROADMAP_AND_STATUS.md` |
| Quality governance, Android validation, Gradle and MCP validation | `DEVELOPMENT_AND_QUALITY.md` |
| Asset quality, humanoid generator, NPC/movement and multimedia generators | `FEATURES_AND_ASSETS.md` |
| Bytecode, portable core, math, scene3D, geometry, renderer, mesh and WASM | `ENGINE_TECHNICAL_CONTRACTS.md` |
| Engine comparisons, Godot/archive audits, AiStudio and legacy AIDE references | `RESEARCH_AND_PROVENANCE.md` |
| Performance/audio notes and security/fuzz research | `DEVELOPMENT_AND_QUALITY.md`, `RESEARCH_AND_PROVENANCE.md` |
| Renderer, mesh, NPC, audio and device-adaptation plans | `ARCHITECTURE.md`, `FEATURES_AND_ASSETS.md`, `ROADMAP_AND_STATUS.md` |
| Asset Workshop ZIP/3D-preview delivery | `FEATURES_AND_ASSETS.md`, `ROADMAP_AND_STATUS.md` |
| Research-run Markdown history | `RESEARCH_AND_PROVENANCE.md` |
