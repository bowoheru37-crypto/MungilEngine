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
| `nativeExecutableBytes` | Linked host-native executable size from the generated C99 source plus a minimal ABI runner; null only when the selected host compiler is unavailable |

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

## Verified host-native C99 measurements — 20 December 2026

PR #555 merged as `163a60817c97090854bcbb3c0e59902ba57c2d40`. The exact-head Web CI run `50660888615` passed Node.js 22.24.0, 24.24.0 and 26.15.0, CodeQL C/C++, JavaScript/TypeScript, Actions and Python, and Dependency Review. Each run compiled and executed all three corpus binaries through the existing C99 ABI with no runtime trap. The uploaded JSON artifacts were inspected and were identical for the native measurements.

| Corpus | Native executable bytes | WASM v1 bytes | C99 source bytes |
|---|---:|---:|---:|
| tiny_emit | 14,464 | 518 | 2,493 |
| loop_lerp | 14,464 | 814 | 4,926 |
| enum_for_patrol | 14,464 | 825 | 4,741 |

**Measured environment:** Linux x64, `cc (Ubuntu 15.2.0-16ubuntu1) 15.2.0`; flags `-std=c99 -Os -DNDEBUG -s -Wall -Wextra -Werror -Wno-unused-function`. The executable includes the generated C99 program plus a minimal `main()` runner and host C runtime/startup. The identical 14,464-byte sizes show that host executable overhead dominates this small corpus; they do not mean the program payloads are equal in size.

These are reproducible host-native baseline measurements, not Android ARMv7/ARM64 binaries, APK/AAB sizes, shared-library sizes, freestanding payloads or zero-runtime claims. A cross-toolchain and actual device run are required before making Android portability or footprint claims.

## Next benchmark stages

1. **Differential correctness:** compare only feature-equivalent supported subsets against the reference evaluator and MBIN2/WASM/C99 backends; preserve explicit rejection for unsupported IR.
2. **Runtime and memory:** report separately from artifact size, with workload, warmup, repetitions, allocation policy and target environment.
3. **ARMv7/ARM64 and Android:** use declared cross toolchains and actual API 21+ emulator/device runs; record APK/AAB/shared-library size, cold start, peak/steady RAM, frame-time percentiles, GC pauses, thermal and battery data.
4. **Standalone runtime and embedded footprint:** separate generated program payload from CRT/startup/harness overhead; measure the runtime library and minimal freestanding/embedded target only when a supported target ABI and toolchain are defined.

Do not create a parallel compiler, backend, validator or inspector. Reuse existing WABT tests and `src/engine/wasm/moduleInspector.ts`. Keep these stages in appropriately scoped implementation PRs rather than expanding the documentation-only scope of #434.

## Important limits

This command measures compiler outputs and, when a host C compiler is available, linked host-native executables. It does not claim to measure:
- Android ARMv7/ARM64 or other cross-target executable/shared-library size;
- freestanding program payload separated from host C runtime/startup and the minimal runner;
- APK/AAB size, peak RAM, startup time, throughput, thermal or battery behavior.

Those require separately declared target toolchains and actual linked artifacts. Native comparisons must record compiler/linker versions, target triple, optimization and LTO flags, strip/debug policy, libc/runtime choice and section-size reports. WASM comparisons must record the WAT-to-WASM toolchain, optimization flags, imports and memory limits.

No arbitrary byte ceiling is introduced. Establish repeatable baselines first, then add per-target regression budgets without removing verifier checks, bounds checks, capability enforcement or required metadata.
