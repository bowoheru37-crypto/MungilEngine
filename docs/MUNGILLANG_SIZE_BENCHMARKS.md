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

## Important limits

This command measures compiler outputs only. It does not claim to measure:
- linked native executable or shared-library size;
- binary `.wasm` size after WAT compilation/optimization;
- runtime helper/library inclusion after native linking;
- APK/AAB size, peak RAM, startup time, throughput, thermal or battery behavior.

Those require separately declared target toolchains and actual linked artifacts. Native comparisons must record compiler/linker versions, target triple, optimization and LTO flags, strip/debug policy, libc/runtime choice and section-size reports. WASM comparisons must record the WAT-to-WASM toolchain, optimization flags, imports and memory limits.

No arbitrary byte ceiling is introduced. Establish repeatable baselines first, then add per-target regression budgets without removing verifier checks, bounds checks, capability enforcement or required metadata.
