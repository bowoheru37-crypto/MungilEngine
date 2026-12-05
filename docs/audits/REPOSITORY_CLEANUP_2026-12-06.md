# Repository Cleanup — 2026-12-06

## Safety and Git history

- Original branch tips were backed up under `backup/pre-cleanup/` before cleanup. The backup set contains a matching backup for each of the 82 original branch refs, including `main`.
- The backup branch for the original main tip is `backup/pre-cleanup/main`, pointing to `e6c3f5a38b42ac43abaf384e02c109ed39d5ab58`.
- Commit history was preserved. No squash, rebase, force-push, or history rewrite was performed.
- All 13 open PRs (#71–#84) were closed without merging. Their head commits remain reachable through the backup refs.
- Non-main branch deletion is still pending: the connected GitHub actions available in this session can create and update refs but do not expose a branch/ref deletion operation. Do not interpret backup refs as deletion of the original branches.

## Mainline changes

- `9c97c723fbc1347a02eea349c80ea4400b750e26`: removed `archive-import/` and `Compressedfile.zip` from the active mainline tree.
- `6de13931ae3724530e5d15fd95ce67498ec3be93`: removed five archive-specific extraction/manifest validation scripts and their standalone tests because the archive snapshot is no longer in the active tree.
- `0db590f94323325cd46aebbc9a99482a3f6cca84`: removed the unused standalone `studio-pwa/` shell and three root-level Atelier JSON artifacts that were unused or duplicated by the retained public asset.
- The 17.3 MB `public/assets/aistudio/studio__1__702a816d.html` standalone export was also retired from active mainline because no runtime or source reference points to it. The pre-cleanup backup preserves it.

## Size impact

Before cleanup, the recursive main tree contained 2,015 entries and 167,559,332 bytes of tracked blobs.
After the initial archive retirement, it contained 347 entries and 26,979,819 bytes.
After follow-up cleanup and orphaned export retirement, it contained 332 entries and 9,595,928 bytes.
The active tree therefore dropped by 157,963,404 bytes (about 94.3%) relative to the original tracked-blob total.

This is a working-tree/tree-size reduction, not a Git object database reduction. Because history was intentionally preserved, old blobs remain reachable through historical commits and backup branches; repository storage and clone size will not fall by the same amount until history is rewritten and garbage-collected.

## Deliberate limitations

- The archive snapshot was not individually reviewed file-by-file for licensing or source provenance before retirement. It remains recoverable from `backup/pre-cleanup/main`.
- No runtime implementation was deleted based solely on similar names. Cross-platform C99, TypeScript, and Kotlin implementations remain until API parity and lifecycle ownership can be tested.
- No broad constructor/dead-code rewrite has been committed. That requires a complete dependency/call-site audit and passing regression suites.
- The Android CI run for the cleanup head was still in progress at the last check. Build and unit-test success are not claimed here.
- Original non-main branches have not yet been deleted.

## Verification targets

Run on the cleanup head:

```bash
npm ci
npm test
npm run lint
npm run build
npm run assets:optimize
bash scripts/run-security-scan.sh
bash scripts/run-static-analysis.sh
cmake -S portable-core -B build -DMUNGIL_ENABLE_SANITIZERS=ON
cmake --build build --parallel
ctest --test-dir build --output-on-failure
gradle :app:testDebugUnitTest
gradle :app:assembleDebug
gradle :app:assembleRelease
```
