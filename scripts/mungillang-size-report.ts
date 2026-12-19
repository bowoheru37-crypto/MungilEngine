/**
 * Reproducible Mungil Language artifact-size report.
 *
 * Run with: npx tsx scripts/mungillang-size-report.ts
 * Reports serialized/container, generated-source, and validated WebAssembly
 * binary sizes. Native executable sizes require a selected target toolchain.
 */
import wabtFactory from 'wabt';
import {
  MUNGIL_LANG_VERSION,
  MUNGIL_PRESET_PROGRAMS,
  MUNGIL_SEMANTICS_V1,
} from '../src/engine/mungilLang.ts';
import { measureCanonicalCorpusBaseline } from '../src/engine/mungilCompact.ts';
import { compileMungilToWat } from '../src/engine/mungilWatBackend.ts';
import { inspectWasmImportsExports } from '../src/engine/wasm/moduleInspector.ts';

const tinySource = 'module corpus.tiny\ncapability emit\nfn main() -> void { emit(7) }';
const corpus = [
  { tier: 'tiny', id: 'tiny_emit', source: tinySource, capabilities: ['emit'], profile: 'tiny' },
  {
    tier: 'typical',
    id: 'loop_lerp',
    source: MUNGIL_PRESET_PROGRAMS.find((preset) => preset.id === 'loop_lerp')?.source,
    capabilities: ['emit', 'mem'],
    profile: 'balanced',
  },
  {
    tier: 'engine_realistic',
    id: 'enum_for_patrol',
    source: MUNGIL_PRESET_PROGRAMS.find((preset) => preset.id === 'enum_for_patrol')?.source,
    capabilities: ['emit', 'spawn3d', 'mem'],
    profile: 'portable',
  },
] as const;

const baseline = measureCanonicalCorpusBaseline();
const wabt = await wabtFactory();
const measurements = [];
for (let index = 0; index < corpus.length; index += 1) {
  const entry = corpus[index]!;
  const report = baseline[index]!.report;
  if (!entry.source) throw new Error('Canonical corpus source missing: ' + entry.id);
  const wat = compileMungilToWat(entry.source, {
    allowedCapabilities: [...entry.capabilities],
    profile: entry.profile,
  });
  if (!wat.ok) {
    throw new Error('WAT compilation failed for ' + entry.id + ': ' + JSON.stringify(wat.diagnostics));
  }

  const parsed = wabt.parseWat(entry.id + '.wat', wat.watSource);
  let wasmBytes: Uint8Array;
  try {
    parsed.resolveNames();
    parsed.validate();
    const binary = parsed.toBinary({
      log: false,
      canonicalize_lebs: true,
      relocatable: false,
      write_debug_names: false,
    });
    wasmBytes = new Uint8Array(binary.buffer.byteLength);
    wasmBytes.set(binary.buffer);
  } finally {
    parsed.destroy();
  }

  if (!WebAssembly.validate(wasmBytes.buffer)) {
    throw new Error('WebAssembly.validate rejected canonical corpus module: ' + entry.id);
  }
  const metadata = inspectWasmImportsExports(wasmBytes);
  measurements.push({
    tier: entry.tier,
    id: entry.id,
    compilerPipelineSucceeded: report.ok,
    sourceUtf8Bytes: report.sourceBytes,
    artifacts: {
      mbin2V2ContainerBytes: report.mbin2Bytes,
      mgc1ContainerBytes: report.mgc1Bytes,
      mgc1SavingsPercentVsMbin2: report.mgc1SavingsPercent,
      watTextBytes: report.watBytes,
      wasmBinaryBytes: wasmBytes.byteLength,
      c99GeneratedSourceBytes: report.c99Bytes,
      nativeExecutableBytes: null,
    },
    wasm: {
      validated: true,
      imports: metadata.imports,
      exports: metadata.exports,
    },
    targetAvailability: {
      mbin2V2Container: report.mbin2Bytes !== null,
      mgc1Container: report.mgc1Bytes !== null,
      watText: report.watBytes !== null,
      wasmBinary: true,
      c99GeneratedSource: report.c99Bytes !== null,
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
  });
}

const output = {
  schemaVersion: 'mungillang-size-report-v2',
  compilerVersion: MUNGIL_LANG_VERSION,
  semanticsVersion: MUNGIL_SEMANTICS_V1.id,
  environment: {
    node: process.version,
    platform: process.platform,
    architecture: process.arch,
    wabtVersion: '1.0.39',
    wasmEncoding: 'WABT canonicalize_lebs=true, relocatable=false, write_debug_names=false',
  },
  measurementDefinitions: {
    sourceUtf8Bytes: 'UTF-8 encoded source text',
    mbin2V2ContainerBytes: 'Serialized MBIN2 v2 container bytes',
    mgc1ContainerBytes: 'Serialized MGC1 container bytes',
    watTextBytes: 'Generated WebAssembly Text (WAT)',
    wasmBinaryBytes: 'WABT-compiled WebAssembly v1 binary; validated by WebAssembly.validate and inspected for imports/exports',
    c99GeneratedSourceBytes: 'Generated C99 source text, not a native executable',
    nativeExecutableBytes: 'Not measured; requires an explicitly selected target C toolchain and linker',
  },
  measurements,
  allCorpusPipelinesSucceeded: measurements.every((entry) => entry.compilerPipelineSucceeded),
  allWasmModulesValidated: measurements.every((entry) => entry.wasm.validated),
  limitations: [
    'A successful multi-target report does not imply that every backend supports every source feature.',
    'These are compiler-output measurements, not runtime, APK, shared-library or Android native executable measurements.',
    'WASM binary sizes depend on WABT version and explicit encoding options recorded above.',
    'C99 source bytes are not equivalent to linked native executable bytes.',
    'Compare targets only for equivalent supported features and safety guarantees.',
    'No fixed size budget is asserted until reproducible baselines are collected on declared toolchains and hardware.',
  ],
};

process.stdout.write(JSON.stringify(output, null, 2) + '\n');
if (!output.allCorpusPipelinesSucceeded || !output.allWasmModulesValidated) process.exitCode = 1;
