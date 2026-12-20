# Mungil Language Size Benchmark Procedure

**Status:** benchmark procedure; compiler-output measurements only.  
**Command:** `npx tsx scripts/mungillang-size-report.ts`

## What this command measures

The report uses the canonical corpus and existing compiler functions in `src/engine/mungilCompact.ts`. It emits machine-readable JSON for the tiny, typical and engine-realistic source programs.

| Field | Meaning |
|---|---|
| `sourceUtf8Bytes` | UTF-8 source text size |
| `mbin2V2ContainerBytes` | Serialized MBIN2 v2 container size |
| `mgc1ContainerBytes` | Serialized MGC1 container size |
| `mgc1SavingsPercentVsMbin2` | MGC1 container savings relative to MBIN2 v2 |
| `watTextBytes` | Generated WAT text size; not a binary WASM module |
| `c99GeneratedSourceBytes` | Generated C99 source size; not a native executable |
| `nativeExecutableBytes` | Null until a real native compiler/linker measurement is run |

The report includes compiler/semantics versions, execution environment, target availability, feature set, function reachability counts and diagnostics.

## Reproducibility

Run from the repository root using the repository's pinned Node.js major version and installed dependencies:

```sh
npx tsx scripts/mungillang-size-report.ts > mungillang-size-report.json
```

Keep the raw JSON with the commit SHA, toolchain versions and build flags used for any published comparison. Do not compare measurements from different compiler versions, profiles, feature sets or safety configurations as if they were equivalent.

## Exact measured baseline — 17 December 2026

PR [#434](https://github.com/bowoheru37-crypto/MungilEngine/pull/434), head `1e21b22c139feee014190280e1000c47184a407b`, ran the report on Node.js 22.23.5, 24.22.3 and 26.13.1. All three JSON reports were byte-identical for the corpus measurements, all three compiler pipelines succeeded, and diagnostics were empty.

| Corpus | Source UTF-8 | MBIN2 v2 container | MGC1 container | WAT text | WASM binary | Generated C99 source |
|---|---:|---:|---:|---:|---:|
| tiny | 64 | 23 | 15 | 2,965 | 518 | 2,493 |
| typical | 328 | 147 | 97 | 6,512 | 814 | 4,926 |
| engine_realistic | 319 | 131 | 88 | 6,512 | 825 | 4,741 |

MGC1 container size was 34.78%, 34.01% and 32.82% below MBIN2 v2 for these three corpus entries. This is a narrow serialized-container comparison only. It does not establish a universal compression advantage, execution speed, runtime memory, or semantic equivalence for unsupported features. MGC1 remains experimental.

Exact-head Web CI passed on Node.js 22/24/26, Dependency Review and CodeQL. The Android workflow completed, but Android build, instrumentation and API 21 jobs were skipped due to path-scope classification. No Android acceptance claim follows.

## Verified binary WASM measurements — 20 December 2026

The current canonical `main` report at `75810e35ccf1a78add3bf43caf2d6abad784a46c` now completes the first binary-WASM stage using the existing WAT backend and pinned WABT 1.0.39. The workflow compiled each corpus module with canonical LEB encodings, no relocatable sections and no debug names; validated every emitted module with `WebAssembly.validate`; and inspected imports/exports using the existing WASM module inspector.

| Corpus | WASM v1 binary | Validation | Imported host functions |
|---|---:|---|---|
| tiny | 518 bytes | PASS | `mungil.v1.emit` |
| typical | 814 bytes | PASS | `mungil.v1.emit` |
| engine_realistic | 825 bytes | PASS | `mungil.v1.emit`, `mungil.v1.spawn3d` |

The exact-main GitHub Actions run produced reports on Node.js 22.24.0, 24.24.0 and 26.15.0. The three JSON artifacts contain identical corpus sizes and semantic hashes. All compiler pipelines succeeded, all WASM modules validated, and diagnostics were empty. These are raw WASM module sizes for this small corpus, not compressed download sizes, runtime size, APK size or a claim of universal compactness.

## Next benchmark stages

1. **Native C99 executable:** compile and link the existing scalar C99 output with a declared compiler, linker, target triple, optimization/LTO flags, libc/runtime and strip/debug policy. Record executable and section sizes. Do not call generated C source a binary.
2. **Differential correctness:** compare only feature-equivalent supported subsets against the reference evaluator and MBIN2/WASM/C99 backends; preserve explicit rejection for unsupported IR.
3. **Runtime and memory:** report separately from artifact size, with workload, warmup, repetitions, allocation policy and target environment.
4. **ARMv7/ARM64 and Android:** use declared cross toolchains and actual API 21+ emulator/device runs; record APK/AAB size, cold start, peak/steady RAM, frame-time percentiles, GC pauses, thermal and battery data.

Do not create a parallel compiler, backend, validator or inspector. Reuse existing WABT tests and `src/engine/wasm/moduleInspector.ts`. Keep these stages in appropriately scoped implementation PRs rather than expanding the documentation-only scope of #434.

## Important limits

This command measures compiler outputs only. It does not claim to measure:
- linked native executable or shared-library size;
- binary `.wasm` size after WAT compilation/optimization;
- runtime helper/library inclusion after native linking;
- APK/AAB size, peak RAM, startup time, throughput, thermal or battery behavior.

Those require separately declared target toolchains and actual linked artifacts. Native comparisons must record compiler/linker versions, target triple, optimization and LTO flags, strip/debug policy, libc/runtime choice and section-size reports. WASM comparisons must record the WAT-to-WASM toolchain, optimization flags, imports and memory limits.

No arbitrary byte ceiling is introduced. Establish repeatable baselines first, then add per-target regression budgets without removing verifier checks, bounds checks, capability enforcement or required metadata.
