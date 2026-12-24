# Repository Maintenance and Branch Hygiene

## 1. Documentation consolidation

The maintained documentation is indexed by [docs/README.md](README.md), which assigns one canonical owner per subject. The primary category owners are:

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

### Current documentation inventory — 18 December 2026

A recursive inventory of canonical `main` at `1377397aecde5b1e0f6f42db59d3c48b4fdc6106` found 724 tracked files, including 82 Markdown files. The Git tree contains no byte-identical Markdown/documentation blobs. It contains three exact-content duplicate groups, all platform assets rather than documentation or source:

- `app/src/main/res/drawable/img_hero_stage.jpg` and `public/assets/img_hero_stage.jpg` — platform-specific copies; retain until usage/build ownership proves a safe shared asset path.
- `app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml` and `ic_launcher_round.xml` — Android resource variants; do not merge solely because bytes match.
- `public/apple-touch-icon.png` and `public/icons/mungil-192.png` — PWA/browser icon roles; preserve until manifest/platform references are reconciled.

This is a structural/hash inventory, not proof that all semantic overlap has been resolved. The three tiny continuation-audit files for 7 December and 9 December contained only superseded notices pointing to the 12 December canonical audit; their sole live reference has been redirected and the redundant stubs are removed in this cleanup PR. The 12 December audit remains the historical continuation record; later dated audits retain unique later evidence. The highest-confidence narrative consolidation found in this pass was two competing live status headers in `MASTER_PRODUCT_ROADMAP.md`; these have been retired in favor of `ROADMAP_AND_STATUS.md` as the single live status owner. The master roadmap remains the owner for product direction and stable work-package definitions. The legacy `MUNGIL_WORLD_ENGINE_ROADMAP.md` is already a short compatibility redirect and must remain so; its implementation roadmap is the sole World Engine owner.

Several similarly named MungilLang math documents are intentionally separate: ABI proposal, M0 implementation inventory, TypeScript reference semantics, C99 numerics, linear algebra, number theory and source-module implementation each have different authority and evidence. Do not combine them into a single oversized file or duplicate their API catalogues. Likewise, dated continuation audits preserve historical evidence; do not copy their old PR/CI inventories into current status.

**Cleanup boundary:** no source, test, runtime asset, manifest, lockfile, workflow or contract version was deleted in this pass. Three redirect-only audit stubs with no unique historical facts were removed after redirecting their only live reference; their prior contents remain recoverable in Git history. No code-level duplicate constructor/variable cleanup is claimed; that requires language-aware reference and symbol analysis plus tests, not a filename/hash heuristic.

## 2. Source and file redundancy audit — 23 December 2026

The focused semantic consolidation is tracked in [PR #677](https://github.com/bowoheru37-crypto/MungilEngine/pull/677). Its current scope centralizes the proven duplicate runtime owners and shared helpers without deleting compatibility entry points:

- SoA ECS and prepared MBIN2 VM now have canonical implementations; `runtime/zeroGc.ts` remains a compatibility re-export.
- Google media redirect validation has one owner; the legacy module remains a compatibility re-export.
- Base64 byte encoding and decoding now have one Node/browser-compatible `runtime/core.ts` owner used by media, music, scene, pipeline, Studio, asset staging and typed-bundle serialization (with a compatibility re-export from `runtime/domUtils.ts`); PNG data URLs, external-image cache decoding and SVG export also use the shared byte/UTF-8 encoders. The shared `utf8ToBase64` handles Node and older browser runtimes; typed-bundle's public whitespace-tolerant/null-on-invalid decoder contract is preserved. Byte formatting, RGB-to-hex formatting, file-extension extraction, Upstash REST URL/token format validation shared by the connection resolver and `serverSafety.ts` environment audit across quota, Provider Vault, production-run journal, Firebase revocation and MCP OAuth stores, binary integer readers and bounded ASCII extraction across storage/media, asset intake/staging, generation contracts, adaptive asset sniffing and server media signatures use shared utility owners; plain-record validation and numeric clamping also use shared owners. Gemini API keys and Upstash bearer tokens now share one printable-ASCII secret validator in `runtime/core.ts`. Camera2D, blueprint runtime adaptation, inspector grid/UI, archive progress, animation time, input buffering, nature shader options, tilemap opacity, sprite-atlas bounds, offline-video progress/dimensions, offline-music calculations, asset prefetch limits, level-editor brush radius, shard combo bounds and sandbox save restoration reuse the canonical `clamp`/`clampFinite`/`clampInt` primitives. `productionPipelineExecutor` now reuses `clampInt`; all four fallback values are within their bounds, preserving its prior flooring and fallback behavior. Keep `mungilStdMath.clamp` separate because its portable MungilLang ABI returns `null` for invalid inputs and is deliberately dependency-free. Per-pixel image/sprite loops and hot simulation loops retain inline clamps where a function call could regress low-end performance. `humanoidAnatomy.ts` now reuses the shared `isPlainRecord` and `clamp` instead of keeping local copies.
- Android/Web platform adapters and domain-specific validation remain separate where their contracts or execution environments differ.
- Cloud-save gameplay/settings updates now share one commit-and-persist owner while keeping their distinct sanitized record inputs.
- Archive asset collection uses one progress reporter for accepted and rejected assets without changing skip reasons or progress text.
- BMP bitfield mask validation, 3D scene-node transform writes, compiled-image persistence records, and canonical-envelope reference extraction each have one shared helper owner.
- These are source-level deduplication changes; they do not collapse format-specific DIB offsets, structural versus relational contract validation, or IndexedDB/custom persistence boundaries.
- RuntimeKernel normal and fault teardown now share one reverse-order resource-release owner while preserving the distinct final states.
- OBJ-to-GLB paths now share triangle-normal accumulation and vertex-normal normalization for grouped and flat mesh inputs; the grouped material index traversal remains distinct.
- Media decoder RGB hex parsing now reuses the canonical color parser rather than maintaining a duplicate parser.
- Prompt builders share one priority/guardrail header constructor; prompt text and prioritized prompt IR retain their separate assembly paths.
- Low/high shelf EQ coefficients share one parameterized biquad implementation with opposite shelf signs; the acoustic formulas remain mathematically distinct.
- Bounded crowd-neighbor insertion now uses one in-place sorted insertion path for both initial fill and replacement, retaining the fixed scratch arrays and tie-breaking.
- Local provider-vault save and clear operations share one auth-generation-aware status/error handler; the server-backed clear flow remains separate.
- Cloud Run validation and failover smoke scripts share local port allocation and readiness polling through `scripts/helpers/local-http-server.mjs`, with their different early-exit messages preserved.
- Upstash quota, Provider Vault, production-run journal and MCP OAuth stores now share the same bounded, non-redirecting POST request construction helper while retaining independent response bounds, transport injection and domain-specific error mapping. MCP OAuth can pass its already size-checked serialized payload without serializing twice.

A fresh recursive Git tree inventory of canonical main at `1cff6d26d14fdc22bce57ae2aa71bb652bbebba4` contained 915 entries and was not truncated. Exact blob-hash comparison found three duplicate-content groups:

- `app/src/main/res/drawable/img_hero_stage.jpg` and `public/assets/img_hero_stage.jpg`.
- `app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml` and `ic_launcher_round.xml`.
- `public/apple-touch-icon.png` and `public/icons/mungil-192.png`.

These are retained because they occupy distinct Android/browser/PWA resource roles; identical bytes alone do not establish that their references, packaging or lifecycle can be unified safely. Git does not track empty directories, so folder-level review must use the tracked tree and references rather than assuming a physical empty-folder inventory.

A jscpd 4.0.5 scan was run on a working-tree snapshot based on `cd9299cb2ecee44c0a2b1986326cb2c713598d4b`, with the additional helper refactors applied locally. It covered 529 source/config files and 136,477 lines, reporting 65 clone pairs overall (748 duplicated lines; 0.55%). Filtering out test/spec paths left 32 candidate pairs; these are syntactic candidates, not confirmed semantic duplicates. The PR branch advanced after this scan, so these numbers are not an exact-current-head residual count. A fresh full scan and semantic classification on the latest PR head remain required. Do not claim that all source duplication has been eliminated, and do not merge platform-specific implementations merely because their code looks similar.

### Exact-blob inventory — canonical main `1ae55f27c35845600f2c24ede68416104b40bb69` (24 December 2026)

A non-truncated recursive Git tree contained 931 entries. Exact Git blob comparison found four duplicate-content groups:

- `favicon.ico`, `public/favicon.ico`, and `dist/favicon.ico` (287,321 bytes each). The root-level `favicon.ico` had no tracked source/config reference; `index.html` explicitly links `/icons/mungil-192.png`, while `public/favicon.ico` remains available as the conventional static fallback and `dist/favicon.ico` is the generated Vite copy served from `DIST_DIR`. The unreferenced root-level copy is removed by the cleanup PR; retain the public source and generated distribution copy.
- `app/src/main/res/drawable/img_hero_stage.jpg` and `public/assets/img_hero_stage.jpg` — retain both platform-specific packaged assets.
- `app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml` and `ic_launcher_round.xml` — retain both Android resource IDs because `AndroidManifest.xml` references them separately as `android:icon` and `android:roundIcon`.
- `public/apple-touch-icon.png` and `public/icons/mungil-192.png` were byte-identical (192×192 PNG). `index.html` now points the Apple touch icon link to the canonical `/icons/mungil-192.png`, and the service-worker shell precaches that URL once; the redundant root asset is removed. The 512×512 PWA icon remains separate because it has a different resolution/purpose.

This hash inventory proves byte identity only. It does not prove semantic source duplication, unused constructors, variable redundancy, licensing equivalence or safe platform replacement. No other binary, source or test file is deleted by this change. A fresh current-head AST/jscpd semantic scan is still required before claiming repository-wide source deduplication.

### Current exact-blob inventory — canonical main `887fc672f06d5430f151b3b605204dc728fba6e1` (25 December 2026)

A fresh, non-truncated recursive Git tree contains 936 entries (829 tracked blobs). Exact blob-hash comparison finds only two byte-identical groups:

- `app/src/main/res/drawable/img_hero_stage.jpg` and `public/assets/img_hero_stage.jpg` (858,973 bytes). Keep both until Android and browser packaging are routed through one tested asset source; the current copies serve distinct platform paths.
- `app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml` and `ic_launcher_round.xml` (273 bytes). Keep both names because `AndroidManifest.xml` binds `android:icon` and `android:roundIcon` to distinct resource IDs, even though their adaptive-icon XML is currently identical.

The generated `dist/favicon.ico` copy has been removed and `/dist/` is now ignored by Git. The canonical source `public/favicon.ico` remains; Vite and the Cloud Run Docker build regenerate the distribution output from source. The current Git tree contains no tracked `dist/` files.

No other source, test, documentation, manifest or asset blobs are byte-identical in this tree snapshot. This is an exact-content result, not an AST or semantic duplication result: it does not prove that similarly implemented constructors or functions are redundant. Keep the remaining platform-specific assets until their references and build ownership are migrated and tested. A language-aware semantic clone scan is still required before claiming all source-level duplication has been eliminated.

## 3. Safe branch retirement policy

A branch may be deleted only when all conditions hold:

1. Its complete head commit is an ancestor of freshly fetched `main`, or it exactly matches the head SHA of a PR merged into `main` (including squash merges).
2. No open PR uses it as a head or base branch.
3. No workflow, release, deployment, scheduled job, or recovery procedure references it.
4. Backup/pre-cleanup refs are explicitly approved for retirement; they are restore points, not ordinary feature branches.
5. The current main SHA and branch head are re-fetched immediately before deletion.
6. Deletion is a normal remote ref deletion, never force-push or history rewrite.

An open PR's head and base branches must be preserved even if their base commit is already merged. Re-read the current open-PR inventory immediately before pruning. The 7 December 2026 16:56 WIB example below is a historical checkpoint only; it is not the current PR inventory.

Never delete branches based on naming similarity, age, inactivity, or an assumption that a PR was merged. Protect all current open PR head/base refs.

## 4. Guarded pruning helper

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

## 5. Historical cleanup record

The prior cleanup recorded 213 branch refs at its start, deleting 38 ancestor-merged refs and 47 exact squash-merged PR head refs, leaving 128 refs at that time. Seven PRs were open at that historical checkpoint. These counts are historical and must not be represented as current.

The earlier cleanup preserved divergent branches and backup refs not proven integrated. Ten legacy Markdown reference files under `public/assets/aistudio/` were consolidated as documentation; public HTML demos, images, JSON setup data and GLB/runtime assets were retained pending independent usage, provenance and license review.

The previous maintenance report recorded `main` as unprotected. This maintenance process does not change branch protection or required checks.

## 6. Historical audit snapshot — 7 December 2026, 16:56 WIB

> Historical evidence only. Do not use these counts, branches, PRs or SHAs as current repository state. The live status is maintained in [Roadmap and Status](ROADMAP_AND_STATUS.md).

- Current mainline source merge: PR #169 merge commit `784ea5842a57e72cf7c67da99113b501a88d8004`. README and status-only follow-up commits may move main HEAD beyond this validated code merge.
- Branch inventory: **162 refs** observed across two pages (100 + 62). `main` remains one of them. No remote branch has been deleted; the repository is not yet one-branch-only.
- Current open PR inventory: only #164 remains open, draft, with head `feat/base44-cloud-projects-scores` and base `main`. Preserve both while that PR is open.
- **Safe deletion candidate 1:** `feat/ai-prompt-provider-console-ready`, exact head `30df0d4dd1f7d183707e014ba34dca4214f9f093`, matches the head of merged PR #168 targeting main. Squash merge means its original history is not an ancestor of main, so the helper's exact merged-PR-head check is the relevant proof. No current open PR references it.
- **Safe deletion candidate 2:** `chore/release-stabilization-2026-12-07`, exact head `73a6df962a347db9bb602ae3390bf8b1a78927cd`, matches the head of merged PR #169 targeting main. No current open PR references it.
- These two are the only old refs positively confirmed safe in this specific review. Other historical refs should be evaluated by a fresh helper dry-run and their full unique diffs; do not infer safety from their names or age.
- Preserve `feat/base44-cloud-projects-scores` while PR #164 remains open. Other AI/prompt branches previously checked (`feat/ai-prompt-provider-console`, `feat/ai-prompt-provider-console-clean`, Meta prompt-director, unified generation/image providers and Asset Workshop) contain unique commits or divergent history. Preserve until every unique change is either ported to main or explicitly abandoned after review.
- Backup refs remain excluded by default. They are restore points and require a separate retention decision.
- PR #169 removed five source duplicates and one duplicate Android test from `app/src/main/java/com/example/engine/` and `app/src/test/java/com/example/engine/`. The unique palette mapping test now resides in `app/src/test/java/ai/mungil/engine/GenerationContextTest.kt`. The canonical engine package is `ai.mungil.engine`; the active `com.example.ui` app/UI package was retained.
- The duplicate scan found no byte-identical source-code blobs. Three exact-content groups were platform assets: Android/Web hero-stage JPEG, adaptive-launcher XML variants and PWA Apple touch/192px icons. These remain until their platform-specific usages are safely consolidated.
- The tree still contains repeated basenames under the legacy namespace. Some legacy classes have actual consumers (notably the legacy Bytecode VM used by Studio Lab); do not remove the namespace wholesale. Migrate per-class only after reference, serialization and runtime compatibility checks.
- The pruning helper recomputes the remote ref for each candidate before refresh/deletion, skips symbolic `origin/HEAD`, verifies commit ancestry or an exact merged-PR head, rechecks open PR head/base refs, and excludes backup refs by default. Manual workflow: `.github/workflows/prune-merged-branches.yml`. Default input is dry-run; deletion requires explicit `delete_merged=true`.
- No remote branch was deleted from this session because the connected GitHub actions do not expose a Git ref-delete operation and no authenticated GitHub CLI/local clone is available here. After a maintainer reviews the workflow's dry-run output, the two verified candidates above can be deleted. The branch cleanup workflow can prune all additional refs that it independently proves safe.
- GitHub reports `main.protected=false`; this was not changed.
- Release blockers separate from branch cleanup: PWA/Workbox resolves vulnerable/unsupported `glob@11.1.0` and an affected minimatch range; `bun.lock` is out of sync with `package.json`, and Web CI currently uses lockless npm installation with audit disabled. Issue #110's browser-origin authentication gap, PR #164's unverified Base44 auth/PAT contract and missing physical-device/production evidence remain. See `docs/ROADMAP_AND_STATUS.md`.

## 7. File and asset deletion rules

- Preserve active source, tests, manifests, lockfiles, workflows and referenced public assets.
- Preserve JSONL evaluation fixtures and model catalogs; they are data inputs, not duplicate narrative documents.
- Preserve research scripts, TSV manifests and reproducibility tooling unless independently proven redundant.
- Retire a runtime asset only after recording canonical path, content hash, provenance/license, reference scan and regression evidence.
- Do not treat identical hashes as proof that provenance, licensing or runtime ownership is identical.
- Delete stale docs only after their unique decisions and technical facts are migrated into the canonical category files.

## 8. Source-document migration map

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
