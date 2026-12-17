/**
 * Reproducible Mungil Language artifact-size report.
 *
 * Run with: npx tsx scripts/mungillang-size-report.ts
 * This reports serialized/container and generated-source sizes, not native
 * executable sizes. Native size requires an explicitly selected C toolchain.
 */
import { measureCanonicalCorpusBaseline } from '../src/engine/mungilCompact.ts';
import { MUNGIL_LANG_VERSION, MUNGIL_SEMANTICS_V1 } from '../src/engine/mungilLang.ts';

const entries = measureCanonicalCorpusBaseline();
const measurements = entries.map(({ tier, id, report }) => ({
  tier,
  id,
  ok: report.ok,
  sourceUtf8Bytes: report.sourceBytes,
  artifacts: {
    mbin2V2ContainerBytes: report.mbin2Bytes,
    mgc1ContainerBytes: report.mgc1Bytes,
    mgc1SavingsPercentVsMbin2: report.mgc1SavingsPercent,
    watTextBytes: report.watBytes,
    c99GeneratedSourceBytes: report.c99Bytes,
    nativeExecutableBytes: null,
  },
  targetAvailable: {
    mbin2V2: report.mbin2Bytes !== null,
    mgc1: report.mgc1Bytes !== null,
    watText: report.watBytes !== null,
    c99Source: report.c99Bytes !== null,
    nativeExecutable: false,
  },
  manifest: {
    target: report.manifest.target,
    profile: report.manifest.profile,
    optimize: report.manifest.optimize,
    semanticHash: report.manifest.semanticHash,
    featureSet: report.manifest.featureSet,
    rawFunctionCount: report.manifest.rawFunctionCount,
    liveFunctionCount: report.manifest.liveFunctionCount,
    unreachableFunctionsEliminated: report.manifest.unreachableFunctionsEliminated,
  },
  diagnostics: report.manifest.diagnostics,
}));

const output = {
  schemaVersion: 'mungillang-size-report-v1',
  compilerVersion: MUNGIL_LANG_VERSION,
  semanticsVersion: MUNGIL_SEMANTICS_V1.id,
  environment: {
    node: process.version,
    platform: process.platform,
    architecture: process.arch,
  },
  measurementDefinitions: {
    sourceUtf8Bytes: 'UTF-8 encoded source text',
    mbin2V2ContainerBytes: 'Serialized MBIN2 v2 container bytes',
    mgc1ContainerBytes: 'Serialized MGC1 container bytes',
    watTextBytes: 'Generated WebAssembly Text (WAT), not compiled .wasm bytes',
    c99GeneratedSourceBytes: 'Generated C99 source text, not a native executable',
    nativeExecutableBytes: 'Not measured by this compiler-only report; requires a target C toolchain and linker',
  },
  measurements,
  allCorpusEntriesCompiled: measurements.every((entry) => entry.ok),
  limitations: [
    'These are compiler-output size measurements, not runtime, APK, shared-library or native executable measurements.',
    'WAT text bytes are not equivalent to binary WebAssembly module bytes.',
    'C99 source bytes are not equivalent to linked native executable bytes.',
    'Compare targets only for equivalent supported features and safety guarantees.',
    'No fixed size budget is asserted until reproducible baselines are collected on declared toolchains and hardware.',
  ],
};

process.stdout.write(JSON.stringify(output, null, 2) + '\n');
if (!output.allCorpusEntriesCompiled) process.exitCode = 1;
