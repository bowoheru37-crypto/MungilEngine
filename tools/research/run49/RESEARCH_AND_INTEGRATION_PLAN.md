# RUN49 — 8×21 Research, Curation and Engineering Plan

Date: 2026-11-30  
Repository: `bowoheru37-crypto/MungilEngine`  
Branch: `feature/run49-8x21-research-and-hardening`  
Parent: `feature/run48-research-curation-integration`

## Scope

This run narrows the previous 10+5 target to **5 recommended candidates + 3 unusual candidates in each of 21 domains = 168 candidate repository slots**.

Files:
- `repositories-8x21.tsv`: annotated candidate inventory.
- `repositories-acquire.tsv`: acquisition-runner-compatible manifest (`category|repository|ref|role`).
- `HISTORY.md`: action and verification log.
- The reusable ZIP extractor and acquisition runner remain under `tools/research/run47/`.

**Important evidence status:** the inventory is a curated discovery shortlist, not a completed ranking or a legal/security approval. Candidate identities, repository availability, license, maintenance, source size, release state, and fit still require per-repository verification. Several search domains return noisy or low-signal results; entries marked `unique` are research leads, not endorsements. The manifests are not proof that any repository was cloned.

## Domains and intended value

| Domain | What to study | Mungil integration boundary |
|---|---|---|
| Sprite | batching, UVs, frame metadata, pixel-art workflows | lightweight sprite data and draw ordering |
| Tile | Tiled/LDtk/Ogmo formats, chunking, autotiling | validated sparse chunks; no editor framework in runtime |
| Atlas | rectangle packing, rotation, deterministic layouts | packer algorithm + compact atlas metadata |
| Rig | bone hierarchy, IK, mesh deformation | cached transforms and optional constrained IK |
| Spine | animation mixing, attachments, curve sampling | format adapter only after license/terms review |
| Animation | fixed-step keyframes, state machines, interpolation | immutable tracks and bounded evaluation |
| Movie | timeline and media pipeline concepts | optional offline authoring/export only |
| Film | timecode, color transforms, interchange formats | metadata and rational timebase only |
| CGI | procedural rendering, scene graphs, material systems | math and data formats; no heavyweight renderer |
| Cutscene | event tracks, dialogue, branching timelines | data-driven timeline runner |
| VFX | compositing, vector fields, sparse volumes | small graph schemas and bounded effects |
| Shader | node graphs, validation, shader reflection | constrained graph compiler; no UI-thread compilation |
| Camera | dead zones, smoothing, rails, split-screen | pure math module with deterministic tests |
| Mocap | BVH, retargeting, pose constraints | optional offline import; no bundled ML model |
| Particle | fixed-capacity pools, deterministic emission | bounded CPU pool first; GPU path only when measured |
| Nature | seeded terrain, biome rules, WFC, erosion | deterministic procedural algorithms |
| Physics | broadphase, collision, fixed timestep | extract tested primitives; avoid second physics runtime |
| Mechanics | ability systems, event rules, behavior trees | data-driven events and deterministic rule evaluation |
| Engine | lifecycle, ECS, scene update, input | patterns only; preserve current Kotlin runtime |
| Design | level editors, scene graphs, palettes | editor UX and import/export contracts |
| Constructor / VM | visual programming, bytecode, interpreter | bounded instruction set and verified execution budget |

## Candidate inventory usage

The first five entries in each category are tagged `recommended`; the last three are tagged `unique`. These tags express research priority, not a measured ranking. Do not import code simply because it appears in the manifest.

For every candidate, record:
1. Canonical URL and exact repository owner/name.
2. Default branch and immutable commit SHA.
3. Stars/forks and last meaningful commit/release date.
4. Repository license (SPDX), plus separate licenses for art, audio, fonts, models, and sample datasets.
5. Source size, largest files, native dependencies, transitive dependency count, and expected APK impact.
6. Supported platforms/languages, build reproducibility, tests, security advisories, and provenance.
7. Fit score (0–5), unique feature, integration path, and reject/accept decision.

Reject or quarantine candidates with no clear license, archived/abandoned code, suspicious repository identity, unsafe build steps, binary-only artifacts, unbounded resource behavior, or incompatible license terms. GPL/AGPL and commercial runtime terms require an explicit legal decision. Keep all upstream notices and history when importing any source snapshot.

## Research-derived engineering decisions

### Keep the shipped runtime small
- No full Blender, FFmpeg, Natron, OpenVDB, OpenImageIO, mocap model, or desktop editor dependency in the default Android app.
- Prefer algorithms, schemas, import adapters, and clean-room implementations.
- Keep optional tooling outside the runtime module and measure APK/AAB delta before enabling it.

### Memory, bitmap and lifecycle
- Budget decoded pixel memory, not compressed file size. Bound dimensions and decode concurrency before allocation.
- Downsample to the target viewport; share immutable assets and avoid duplicate loaders/caches.
- Scope asynchronous requests to lifecycle; cancel stale requests and clear retained UI references.
- Account for native and graphics allocations as well as JVM heap. Profile actual physical devices, not only emulators.
- Add explicit release paths for bitmaps, streams, file descriptors, codec sessions, and GPU handles.

Android references:
- [Optimize bitmap memory](https://developer.android.com/topic/performance/memory/bitmaps)
- [Bitmap memory usage](https://developer.android.com/topic/performance/issues/bitmap-memory-usage)
- [Bitmaps and memory](https://developer.android.com/topic/performance/memory/guide/bitmaps)
- [Manage app memory](https://developer.android.com/topic/performance/memory/manage-app-memory)

The Android guidance emphasizes downsampling, reuse, releasing unused assets, lifecycle-scoped requests, and measuring native/graphics allocations rather than relying on Java heap alone. <https://developer.android.com/topic/performance/memory/bitmaps>

### Rendering and frame stability
- Move archive scanning, decoding, shader compilation, file I/O, and import validation off the main thread.
- Use bounded worker pools, cancellation, and capped simulation catch-up.
- Avoid per-frame allocations and unbounded event queues.
- Measure slow/frozen frames and instrument critical UI journeys.

References:
- [Slow rendering](https://developer.android.com/topic/performance/issues/render)
- [Performance measurement](https://developer.android.com/topic/performance/measuring-performance)
- [Common performance issues](https://developer.android.com/topic/performance/issues)

### Supply-chain controls
- Pin accepted sources to immutable commit SHAs.
- Generate/review SPDX SBOMs for dependencies and releases.
- Preserve licenses, notices, source origin, and imported asset provenance.
- Never silently merge an upstream repository wholesale into the Mungil runtime.

Reference:
- [GitHub — Export dependencies as SBOM](https://docs.github.com/en/code-security/how-tos/secure-your-supply-chain/establish-provenance-and-integrity/export-dependencies-as-sbom)

## Acquisition and ZIP workflow

The acquisition manifest can be passed as the second argument to the existing runner:
`bash tools/research/run47/acquire_repositories.sh /path/to/cache tools/research/run49/repositories-acquire.tsv tools/research/run47/safe_extract_zip.py`

The runner performs shallow clones, logs origin and commit, and extracts repository-contained ZIPs to category/repository-specific destinations. It is intended for a trusted local/network-enabled workspace. Review disk requirements before running all 168 candidates.

Do not treat this command as already executed. The GitHub-connected workspace used for this run can create/edit repository files and inspect repository metadata, but does not expose general-purpose local Git clone, archive download/extraction, Gradle execution, emulator, or physical-device profiling. No external clones or ZIP extractions have been performed in this run.

Before bulk acquisition:
- Run a small 2–3 repository pilot.
- Confirm manifest parsing and shell syntax.
- Check disk quota and network budget.
- Pin exact SHAs after vetting; shallow default-branch clones alone are not reproducible.
- Confirm ZIP output rollback, duplicate path rejection, zip-bomb limits, nested archive policy, and destination isolation.
- Review extracted content before build or execution; never run arbitrary upstream scripts automatically.

## Quality gates

- [ ] 168 candidate slots checked for canonical identity and actual repository availability.
- [ ] Every accepted source has immutable commit SHA and license evidence.
- [ ] Duplicate repositories deduplicated by canonical URL + SHA.
- [ ] Source archives and ZIPs scanned and extracted safely, with logs and rollback.
- [ ] No imported dependency without measured integration benefit.
- [ ] Unit/property/fuzz tests for parsers, atlas packing, tile import, animation tracks, bytecode verifier, and asset budgets.
- [ ] Gradle tests, lint, static analysis, dependency audit, debug/release builds.
- [ ] Physical-device baseline: cold/warm startup, frame p50/p95/p99, allocations/frame, GC pauses, Java/native/graphics memory, OOM/ANR, battery and thermal.
- [ ] APK/AAB size and dependency delta recorded.
- [ ] No merge until CI and regression gates pass.

## Current app constraints

The parent RUN48 inspection recorded Kotlin + Jetpack Compose, Java 17, minSdk 24, targetSdk 36, and a relatively lean dependency set. Preserve these constraints unless a measured and justified change is proposed. Do not add a parallel full engine framework.

## Next execution order

1. Verify all 168 candidate URLs and metadata; replace unavailable/noisy entries.
2. Score and rank the 5+3 candidates per domain based on evidence, not stars alone.
3. Pin SHAs and license records for accepted sources.
4. Pilot clone and ZIP extraction; then run the batch acquisition.
5. Run Android unit tests/build/lint and inspect the changed source.
6. Implement only the highest-value small algorithms and add tests/benchmarks.
7. Profile low-RAM Android hardware and reject regressions.
8. Update `HISTORY.md` with exact commands, results, measurements, and remaining risks.
