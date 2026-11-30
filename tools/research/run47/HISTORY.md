# RUN47 Work History

Target: `bowoheru37-crypto/MungilEngine`  
Branch: `feature/run47-visual-engine-research-integration`  
Base: `main`

## 2026-11-30

| Commit | Change | Evidence / status |
|---|---|---|
| `e463c38` | Add RUN47 research scope, verified app baseline, 21 search phrases, candidate seeds and integration constraints | Documentation committed |
| `d32681d` | Add bounded ZIP extraction utility | Code committed; runtime tests not executed |
| `6d3b5f0` | Add shallow Git acquisition and ZIP scan runner | Code committed; script not executed |
| `0d028df` | Fix manifest parsing and deterministic extraction output paths | Code committed |
| `3a339bf` | Add initial repository acquisition manifest | Initial seed list only; not 315 vetted repositories |
| `f7f04af` | Deduplicate repository clones across multiple research categories | Code committed |
| `9cdcd1d` | Replace unverified no-code constructor candidate with GDevelop | Candidate correction |
| `efa361c` | Remove unused import from ZIP extractor | Static cleanup |
| `8323d38` | Validate asset IDs/names/biomes/byte sizes, cap catalog size, make duplicate registration idempotent, use overflow-safe byte accounting and guard pinning | Source change committed; Gradle tests not run |
| `78695ac` | Validate pinned baseline against configured asset budget | Source change committed; Gradle tests not run |
| `fcbac9a` | Add AssetManager unit tests for budget, metadata, idempotence, pinning and unloading | Tests committed; not executed |

## Source inspection notes

- Confirmed native Kotlin + Jetpack Compose app, Java 17, `minSdk 24`, `targetSdk 36` from `app/build.gradle.kts`.
- Existing `AssetManager` was a metadata inventory, not a bitmap/resource loader. Changes are limited to its in-memory asset metadata and budget invariants.
- Search found similar particle runtime implementations in several `archive-import` paths. These are historical snapshots and must not be deleted until canonical source, unique changes, and provenance are compared.
- Existing catalog already contains repository credits and architectural inspiration. These credits are not a verified SBOM or proof that upstream code was vendored.

## Not yet completed

- The 315 target list is not complete. Current TSV is an initial candidate seed manifest, not the final ranked 10+5 list per category.
- No upstream repositories have been cloned.
- No ZIP files have been extracted.
- No external source has been copied into MUNGIL.
- No Gradle build, unit test, instrumentation test, static analysis or device benchmark has been run.
- No NPE/OOM/FC/GC/leak audit can be called complete based on repository search snippets alone.

## Next gates

1. Complete discovery and select 10 primary + 5 unusual projects per category after duplicate/license/provenance screening.
2. Run acquisition script in a disposable, network-enabled workspace with disk quota and malware scanning.
3. Record pinned commit SHA, license, SHA-256, size, dependency inventory and build instructions for each source.
4. Run `gradle :app:testDebugUnitTest` and `gradle assembleDebug`; fix any compile/test regressions before continuing.
5. Profile target hardware before/after each runtime change; keep or revert based on measured results.
6. Adapt only minimal algorithms and add attribution/notice for any adopted code.
