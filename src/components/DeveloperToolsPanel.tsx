import React, { Suspense, useMemo, useRef, useState } from 'react';
import { validateWasmInWorker } from '../engine/wasm/validateInWorker';
import { compileWatInWorker } from '../engine/wasm/compileWatInWorker';
import type { WasmSectionSummary } from '../engine/wasm/moduleInspector';
import {
  findBytePattern,
  MAX_BINARY_SEARCH_INPUT_CHARS,
  parseHexBytePattern,
} from '../engine/binarySearch';
import {
  ASM_PRESET_PROGRAMS,
  buildAssemblySourceMap,
  compileAssembly,
  createRegisterVmScratch,
  disassembleAssemblyBytecode,
  runRegisterVmWithDiagnostics,
  type CompiledAssemblyProgram,
  type RegisterVmDiagnostics,
  type RegisterVmResult,
  type RegisterVmScratchState,
} from '../engine/bytecode';
import {
  compileMungilSource,
  compileMungilToWat,
  evaluateTypedIr,
  formatMungilDiagnostics,
  MAX_MUNGIL_IR_STEPS,
  MAX_MUNGIL_SOURCE_CHARS,
  MUNGIL_LANG_VERSION,
  MUNGIL_PRESET_PROGRAMS,
  type MungilCompileResult,
  type MungilIrExecutionResult,
  type TypedIrProgram,
} from '../engine/mungilLang';
import { compileMungilToC99 } from '../engine/mungilC99Backend';
import {
  serializeTypedProgramBundle,
  verifyTypedBundleRoundTrip,
  type SerializedTypedProgramBundle,
  type TypedBundleRoundTripReport,
} from '../engine/mungilTypedSerialization';
import {
  compileGameProductionRequest,
  type GameProductionCompileResult,
} from '../engine/gameProductionCompiler';
import {
  executeProductionPipeline,
  type ProductionPipelineRunReport,
} from '../engine/productionPipelineExecutor';
import {
  buildSampleSvgAssetBytes,
  compileImageToMungilAsset,
  MUNGIL_IMAGE_ROLES,
  type MungilCompiledImagePackage,
  type MungilImageAssetRole,
} from '../engine/mungilImageCompiler';
import {
  registerCompiledImagePackage,
  releaseRegisteredImageBundle,
  type RegisteredImageAssetBundle,
} from '../engine/unifiedAssetPipeline';
import { liveAssetBridge } from '../engine/liveAssetBridge';
import type { AssetDeviceTier } from '../engine/assetManager';
import { formatBytes, triggerBlobDownload } from '../engine/runtime/domUtils';
import {
  Activity, Binary, Bot, CheckCircle2, Copy, Cpu, Download,
  FileCode2, FileUp, GitBranch, Image as ImageIcon, Play, Search, ShieldCheck, Sparkles, Square, Terminal,
} from 'lucide-react';

const GuideMcpPanel = React.lazy(() => import('./GuideMcpPanel').then((m) => ({ default: m.GuideMcpPanel })));
const LogsDebugPanel = React.lazy(() => import('./LogsDebugPanel').then((m) => ({ default: m.LogsDebugPanel })));

type ToolMode = 'binary' | 'wasm' | 'mungil' | 'pipeline' | 'image_asset' | 'logs' | 'guide';
type MungilDialect = 'mg' | 'mgasm';
type MungilOutputTab = 'exec' | 'ir' | 'asm' | 'wat' | 'c99' | 'bundle';
const MAX_FILE_BYTES = 8 * 1024 * 1024;
const HEX_PAGE_BYTES = 512;

function downloadText(name: string, content: string, type = 'text/plain'): void {
  triggerBlobDownload(name, content, type);
}

function downloadBytes(name: string, bytes: Uint8Array): void {
  triggerBlobDownload(name, bytes.slice().buffer as ArrayBuffer, 'application/wasm');
}

function describeWasm(bytes: Uint8Array): string | null {
  if (bytes.length < 8) return 'File terlalu pendek untuk menjadi modul WebAssembly.';
  const magic = [0x00, 0x61, 0x73, 0x6d];
  const version = [0x01, 0x00, 0x00, 0x00];
  if (!magic.every((value, index) => bytes[index] === value)) return 'Magic header WebAssembly tidak valid.';
  if (!version.every((value, index) => bytes[index + 4] === value)) return 'Versi binary WebAssembly tidak didukung.';
  return null;
}

const DEFAULT_WAT = `;; MungilEngine WebAssembly workspace
(module
  (func $add (param $a i32) (param $b i32) (result i32)
    local.get $a
    local.get $b
    i32.add
  )
  (export "add" (func $add))
)`;

const DEFAULT_C = `// Portable native module source
#include <stdint.h>

int32_t mungil_add(int32_t a, int32_t b) {
  return a + b;
}
`;

export function DeveloperToolsPanel() {
  const [mode, setMode] = useState<ToolMode>('mungil');
  const [fileName, setFileName] = useState('');
  const [bytes, setBytes] = useState<Uint8Array | null>(null);
  const [offset, setOffset] = useState(0);
  const [searchTerm, setSearchTerm] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [wasmStatus, setWasmStatus] = useState<'idle' | 'valid' | 'invalid'>('idle');
  const [wasmImports, setWasmImports] = useState<string[]>([]);
  const [wasmExports, setWasmExports] = useState<string[]>([]);
  const [wasmSections, setWasmSections] = useState<WasmSectionSummary[]>([]);
  const [isCompilingWat, setIsCompilingWat] = useState(false);
  const [language, setLanguage] = useState<'wat' | 'c' | 'rust'>('wat');
  const [source, setSource] = useState(DEFAULT_WAT);
  const [mungilDialect, setMungilDialect] = useState<MungilDialect>('mg');
  const [mungilSource, setMungilSource] = useState<string>(MUNGIL_PRESET_PROGRAMS[0]!.source);
  const [mungilOptimize, setMungilOptimize] = useState(true);
  const [mungilMaxSteps, setMungilMaxSteps] = useState(512);
  const [mungilOutputTab, setMungilOutputTab] = useState<MungilOutputTab>('exec');
  const [mungilCompileRes, setMungilCompileRes] = useState<MungilCompileResult | null>(null);
  const [mungilIrSnapshot, setMungilIrSnapshot] = useState<TypedIrProgram | null>(null);
  const [mungilWatText, setMungilWatText] = useState('');
  const [mungilC99Text, setMungilC99Text] = useState('');
  const [mungilVmRes, setMungilVmRes] = useState<RegisterVmResult | null>(null);
  const [mungilVmDiag, setMungilVmDiag] = useState<RegisterVmDiagnostics | null>(null);
  const [mungilTrapLoc, setMungilTrapLoc] = useState<string>('');
  const [mungilIrRes, setMungilIrRes] = useState<MungilIrExecutionResult | null>(null);
  const [asmCompileRes, setAsmCompileRes] = useState<CompiledAssemblyProgram | null>(null);
  const [mungilDiagText, setMungilDiagText] = useState('');
  const [mungilBundle, setMungilBundle] = useState<SerializedTypedProgramBundle | null>(null);
  const [mungilBundleJson, setMungilBundleJson] = useState('');
  const [mungilRoundTrip, setMungilRoundTrip] = useState<TypedBundleRoundTripReport | null>(null);
  const [pipelinePrompt, setPipelinePrompt] = useState('Lantern guardian defending a misty archipelago temple with dash and frost hazards');
  const [pipelineCompiled, setPipelineCompiled] = useState<GameProductionCompileResult | null>(null);
  const [pipelineReport, setPipelineReport] = useState<ProductionPipelineRunReport | null>(null);
  const [pipelineRunning, setPipelineRunning] = useState(false);
  const pipelineAbortRef = useRef<AbortController | null>(null);
  const [imgRole, setImgRole] = useState<MungilImageAssetRole>('character');
  const [imgIncludeStates, setImgIncludeStates] = useState(true);
  const [imgFriendlyNpc, setImgFriendlyNpc] = useState(false);
  const [imgTierOverride, setImgTierOverride] = useState<'auto' | AssetDeviceTier>(0);
  const [imgSourceBytes, setImgSourceBytes] = useState<Uint8Array | null>(null);
  const [imgSourceName, setImgSourceName] = useState('');
  const [imgPreviewUrl, setImgPreviewUrl] = useState('');
  const [imgCompiledPkg, setImgCompiledPkg] = useState<MungilCompiledImagePackage | null>(null);
  const [imgBundleInfo, setImgBundleInfo] = useState<{ assetKey: string; atlasFrames: number } | null>(null);
  const imgFileInputRef = useRef<HTMLInputElement>(null);
  const registeredBundleRef = useRef<RegisteredImageAssetBundle | null>(null);
  const vmScratchRef = useRef<RegisterVmScratchState | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    return () => {
      if (imgPreviewUrl) URL.revokeObjectURL(imgPreviewUrl);
    };
  }, [imgPreviewUrl]);

  React.useEffect(() => {
    return () => {
      if (registeredBundleRef.current) {
        releaseRegisteredImageBundle(registeredBundleRef.current, { unloadUnused: true });
        registeredBundleRef.current = null;
      }
    };
  }, []);

  const compileImageBytesWithMungil = (
    rawBytes: Uint8Array,
    rawName: string,
    roleOverride = imgRole,
    includeStates = imgIncludeStates,
    friendly = imgFriendlyNpc,
    tierMode = imgTierOverride
  ) => {
    setError('');
    setNotice('');
    if (registeredBundleRef.current) {
      releaseRegisteredImageBundle(registeredBundleRef.current, { unloadUnused: true });
      registeredBundleRef.current = null;
    }
    const result = compileImageToMungilAsset(rawBytes, {
      role: roleOverride,
      fileName: rawName,
      includeMovementStates: includeStates,
      friendlyNpc: friendly,
      ...(tierMode === 'auto' ? {} : { tier: tierMode }),
    });
    if (!result.ok) {
      setImgCompiledPkg(null);
      setImgBundleInfo(null);
      setError(`Image compile failed: ${result.error}`);
      return;
    }
    const reg = registerCompiledImagePackage(result);
    if (reg.ok) {
      registeredBundleRef.current = reg.bundle;
      setImgBundleInfo({
        assetKey: reg.bundle.assetKey,
        atlasFrames: reg.bundle.atlasFrames.size,
      });
    } else {
      setImgBundleInfo(null);
    }
    setImgCompiledPkg(result);
    setImgSourceBytes(rawBytes);
    setImgSourceName(rawName);
    const blob = new Blob([rawBytes.slice().buffer as ArrayBuffer], { type: result.sourceAsset.mime });
    setImgPreviewUrl(URL.createObjectURL(blob));
    setNotice(
      `Compiled ${rawName} (${result.sourceFormat.toUpperCase()}) -> ${result.role} · ${result.movementAnimations.length} states · VM=${result.vmResult.trap}`
    );
  };

  const handleImageAssetUpload = async (file?: File) => {
    if (!file) return;
    if (file.size === 0 || file.size > MAX_FILE_BYTES) {
      setError('Image size must be between 1 B and ' + formatBytes(MAX_FILE_BYTES) + '.');
      return;
    }
    try {
      const nextBytes = new Uint8Array(await file.arrayBuffer());
      compileImageBytesWithMungil(nextBytes, file.name);
    } catch {
      setError('Unable to read image file.');
    }
  };

  const generateSampleForRole = (roleTarget = imgRole) => {
    const sample = buildSampleSvgAssetBytes(roleTarget);
    compileImageBytesWithMungil(sample.bytes, sample.fileName, roleTarget);
  };

  const applyCompiledImageToRuntime = async () => {
    if (!imgCompiledPkg || !imgSourceBytes) return;
    setError('');
    setNotice('');
    try {
      const file = new File([imgSourceBytes.slice().buffer as ArrayBuffer], imgSourceName || `${imgCompiledPkg.assetId}.${imgCompiledPkg.sourceFormat}`, {
        type: imgCompiledPkg.sourceAsset.mime,
      });
      const res = await liveAssetBridge.importAndBindFile(file, imgCompiledPkg.recommendedSlot);
      if (!res.ok) {
        setError(`Live bind failed: ${res.error}`);
        return;
      }
      setNotice(`Applied ${imgCompiledPkg.role} asset to live slot "${res.slotApplied ?? imgCompiledPkg.recommendedSlot}".`);
    } catch {
      setError('Failed to bind compiled asset to live runtime.');
    }
  };

  const loadCompiledImageScriptIntoMungil = () => {
    if (!imgCompiledPkg) return;
    setMungilDialect('mg');
    setMungilSource(imgCompiledPkg.mungilSource);
    setMungilCompileRes(imgCompiledPkg.mungilCompile);
    setMungilVmRes(imgCompiledPkg.vmResult);
    setMungilIrRes(imgCompiledPkg.irOracleResult);
    setMungilIrSnapshot(imgCompiledPkg.mungilCompile.ir);
    setMode('mungil');
    setNotice(`Loaded generated .mg controller for ${imgCompiledPkg.assetId}.`);
  };

  const visibleBytes = useMemo(() => {
    if (!bytes) return [];
    const start = Math.max(0, Math.min(bytes.length, offset));
    return Array.from(bytes.slice(start, start + HEX_PAGE_BYTES));
  }, [bytes, offset]);

  const wasmHeaderError = useMemo(() => (bytes ? describeWasm(bytes) : null), [bytes]);

  const handleFile = async (file?: File) => {
    if (!file) return;
    setError('');
    setNotice('');
    setWasmStatus('idle');
    setWasmImports([]);
    setWasmExports([]);
    setWasmSections([]);
    if (file.size === 0 || file.size > MAX_FILE_BYTES) {
      setError('Ukuran file harus antara 1 B dan ' + formatBytes(MAX_FILE_BYTES) + '.');
      return;
    }
    try {
      const next = new Uint8Array(await file.arrayBuffer());
      setBytes(next);
      setFileName(file.name.slice(0, 120));
      setOffset(0);
      if (mode === 'wasm' || file.name.toLowerCase().endsWith('.wasm')) {
        const headerError = describeWasm(next);
        if (headerError) {
          setWasmStatus('invalid');
          setError(headerError);
          return;
        }
        try {
          const result = await validateWasmInWorker(next);
          setWasmImports(result.imports);
          setWasmExports(result.exports);
          setWasmSections(result.sections);
          setWasmStatus('valid');
          setNotice('WASM module validated.');
        } catch (caught) {
          setWasmStatus('invalid');
          setError('Validation failed: ' + (caught instanceof Error ? caught.message.slice(0, 180) : 'WASM_COMPILE_FAILED'));
        }
      } else {
        setNotice(`Loaded ${file.name}`);
      }
    } catch {
      setError('Unable to read file.');
    }
  };

  const searchBytes = () => {
    if (!bytes || !searchTerm.trim()) return;
    const pattern = parseHexBytePattern(searchTerm);
    if (!pattern) {
      setError('Invalid hex pattern (e.g. DE AD BE EF).');
      return;
    }
    const found = findBytePattern(bytes, pattern);
    if (found < 0) {
      setError('Pattern not found.');
      return;
    }
    setError('');
    setOffset(Math.floor(found / HEX_PAGE_BYTES) * HEX_PAGE_BYTES);
    setNotice('Match at 0x' + found.toString(16).toUpperCase());
  };

  const changeLanguage = (next: 'wat' | 'c' | 'rust') => {
    setLanguage(next);
    setSource(
      next === 'wat'
        ? DEFAULT_WAT
        : next === 'c'
          ? DEFAULT_C
          : '/// Portable Rust source\n#[no_mangle]\npub extern "C" fn mungil_add(a: i32, b: i32) -> i32 {\n    a + b\n}\n'
    );
  };

  const copySource = async () => {
    try {
      await navigator.clipboard.writeText(source);
      setNotice('Copied to clipboard.');
    } catch {
      setError('Clipboard unavailable.');
    }
  };

  const compileWat = async () => {
    if (language !== 'wat') {
      setError('Compiler supports WAT only.');
      return;
    }
    setError('');
    setNotice('');
    setIsCompilingWat(true);
    try {
      const result = await compileWatInWorker(source);
      setBytes(result.bytes);
      setFileName('module.wasm');
      setOffset(0);
      setWasmImports(result.imports);
      setWasmExports(result.exports);
      setWasmSections(result.sections);
      setWasmStatus('valid');
      downloadBytes('module.wasm', result.bytes);
      setNotice('Compiled module.wasm (' + formatBytes(result.bytes.byteLength) + ').');
    } catch (caught) {
      setError('WAT compile failed: ' + (caught instanceof Error ? caught.message.slice(0, 220) : 'WAT_COMPILE_FAILED'));
    } finally {
      setIsCompilingWat(false);
    }
  };

  const compileAndRunMungil = () => {
    setError('');
    setNotice('');
    setMungilTrapLoc('');
    if (!vmScratchRef.current) {
      vmScratchRef.current = createRegisterVmScratch();
    }
    const clampedSteps = Math.max(1, Math.min(MAX_MUNGIL_IR_STEPS, Math.floor(mungilMaxSteps || 512)));
    if (mungilDialect === 'mgasm') {
      const compiled = compileAssembly(mungilSource);
      setAsmCompileRes(compiled);
      setMungilCompileRes(null);
      setMungilWatText('');
      setMungilC99Text('');
      setMungilIrRes(null);
      if (compiled.errors.length > 0) {
        setMungilVmRes(null);
        setMungilVmDiag(null);
        setMungilDiagText(compiled.errors.join('\n'));
        setError(`Assembly error: ${compiled.errors[0]}`);
        return;
      }
      const vmRun = runRegisterVmWithDiagnostics(compiled.instructions, clampedSteps, {
        scratch: vmScratchRef.current,
        traceLimit: 64,
      });
      setMungilVmRes(vmRun.result);
      setMungilVmDiag(vmRun.diagnostics);
      if (vmRun.diagnostics.trapPc !== null) {
        const sMap = buildAssemblySourceMap(mungilSource);
        const line = sMap.lineByPc[vmRun.diagnostics.trapPc];
        const text = sMap.textByPc[vmRun.diagnostics.trapPc];
        if (line !== undefined) {
          setMungilTrapLoc(`ASM line ${line}: ${text ?? ''}`);
        }
      }
      setMungilDiagText('');
      setNotice(`ASM (${compiled.instructions.length} words) · trap=${vmRun.result.trap} · ${vmRun.result.steps} steps`);
      return;
    }

    const compiled = compileMungilSource(mungilSource, { optimize: mungilOptimize });
    const watCompiled = compileMungilToWat(mungilSource, { optimize: mungilOptimize });
    const c99Compiled = compileMungilToC99(mungilSource, { optimize: mungilOptimize });
    setMungilCompileRes(compiled);
    setAsmCompileRes(compiled.assembly);
    setMungilWatText(watCompiled.ok ? watCompiled.watSource : '');
    setMungilC99Text(c99Compiled.ok ? c99Compiled.cSource : '');
    setMungilRoundTrip(null);
    if (compiled.ok && compiled.ir) {
      const serialized = serializeTypedProgramBundle(compiled, { includeMgc1: true });
      if (serialized.ok) {
        setMungilBundle(serialized.bundle);
        setMungilBundleJson(serialized.json);
      } else {
        setMungilBundle(null);
        setMungilBundleJson('');
      }
    } else {
      setMungilBundle(null);
      setMungilBundleJson('');
    }

    if (!compiled.ok && !watCompiled.ok && !c99Compiled.ok) {
      setMungilVmRes(null);
      setMungilVmDiag(null);
      setMungilIrRes(null);
      setMungilIrSnapshot(null);
      setMungilDiagText(formatMungilDiagnostics(compiled.diagnostics));
      setError(compiled.diagnostics[0]?.message ?? 'Compilation failed.');
      return;
    }

    const activeIr = compiled.ir ?? watCompiled.ir;
    setMungilIrSnapshot(activeIr);
    const irExec = activeIr ? evaluateTypedIr(activeIr, { maxSteps: clampedSteps }) : null;
    setMungilIrRes(irExec);

    if (compiled.ok && compiled.assembly) {
      const vmRun = runRegisterVmWithDiagnostics(compiled.assembly.instructions, clampedSteps, {
        scratch: vmScratchRef.current,
        traceLimit: 64,
      });
      setMungilVmRes(vmRun.result);
      setMungilVmDiag(vmRun.diagnostics);
      if (vmRun.diagnostics.trapPc !== null) {
        const sMap = buildAssemblySourceMap(compiled.asmSource);
        const line = sMap.lineByPc[vmRun.diagnostics.trapPc];
        const text = sMap.textByPc[vmRun.diagnostics.trapPc];
        if (line !== undefined) {
          setMungilTrapLoc(`ASM line ${line}: ${text ?? ''}`);
        }
      }
      setMungilDiagText(compiled.diagnostics.length ? formatMungilDiagnostics(compiled.diagnostics) : '');
      setNotice(`Mungil v${MUNGIL_LANG_VERSION} · trap=${vmRun.result.trap} · ${vmRun.result.steps} steps`);
    } else {
      setMungilVmRes(null);
      setMungilVmDiag(null);
      setMungilDiagText(formatMungilDiagnostics(compiled.diagnostics));
      setNotice(`Typed IR + WAT · IR trap=${irExec?.trap ?? 'OK'} · ${irExec?.steps ?? 0} steps`);
    }
  };

  const switchMungilDialect = (next: MungilDialect) => {
    setMungilDialect(next);
    setError('');
    setNotice('');
    setMungilDiagText('');
    setMungilSource(next === 'mg' ? MUNGIL_PRESET_PROGRAMS[0]!.source : ASM_PRESET_PROGRAMS[0]!.source);
  };

  const inspectCompiledBinary = (compiledBytes: Uint8Array, name: string) => {
    setBytes(compiledBytes);
    setFileName(name);
    setOffset(0);
    setMode('binary');
    setError('');
    setNotice(`Loaded ${name} (${formatBytes(compiledBytes.byteLength)})`);
  };

  const openWatInWasmTab = () => {
    if (!mungilWatText) return;
    setLanguage('wat');
    setSource(mungilWatText);
    setMode('wasm');
    setError('');
    setNotice('Loaded generated WAT.');
  };

  const activeMbin2Assembly = mungilCompileRes?.assembly ?? asmCompileRes;
  const activeDisassembly = useMemo(() => {
    if (!activeMbin2Assembly || activeMbin2Assembly.instructions.length === 0) return '';
    const dis = disassembleAssemblyBytecode(activeMbin2Assembly.instructions);
    return dis.errors.length === 0 ? dis.source : activeMbin2Assembly.disassembly.join('\n');
  }, [activeMbin2Assembly]);

  const nextOffset = Math.min(Math.max(0, (bytes?.length ?? 0) - 1), offset + HEX_PAGE_BYTES);
  const previousOffset = Math.max(0, offset - HEX_PAGE_BYTES);

  return (
    <section className="h-full min-h-0 overflow-y-auto bg-slate-50 dark:bg-[#090d16] p-3 text-slate-900 dark:text-slate-100 sm:p-5" aria-label="Developer tools">
      <div className="mx-auto flex w-full min-w-0 max-w-6xl flex-col gap-4">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-lg font-extrabold text-slate-900 dark:text-white">Tools</h1>
          <div className="flex flex-wrap rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#101725] p-1" role="tablist" aria-label="Developer tool">
            <button type="button" role="tab" aria-selected={mode === 'mungil'} onClick={() => { setMode('mungil'); setError(''); setNotice(''); }}
              className={'flex min-h-[40px] items-center gap-1.5 rounded-lg px-3 text-xs font-semibold cursor-pointer ' + (mode === 'mungil' ? 'bg-amber-500 text-slate-950 font-bold' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white')}>
              <Terminal className="w-4 h-4" /> Mungil
            </button>
            <button type="button" role="tab" aria-selected={mode === 'pipeline'} onClick={() => { setMode('pipeline'); setError(''); setNotice(''); }}
              className={'flex min-h-[40px] items-center gap-1.5 rounded-lg px-3 text-xs font-semibold cursor-pointer ' + (mode === 'pipeline' ? 'bg-amber-500 text-slate-950 font-bold' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white')}>
              <GitBranch className="w-4 h-4" /> AI Pipeline
            </button>
            <button type="button" role="tab" aria-selected={mode === 'image_asset'} onClick={() => { setMode('image_asset'); setError(''); setNotice(''); }}
              className={'flex min-h-[40px] items-center gap-1.5 rounded-lg px-3 text-xs font-semibold cursor-pointer ' + (mode === 'image_asset' ? 'bg-amber-500 text-slate-950 font-bold' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white')}>
              <ImageIcon className="w-4 h-4" /> Image &rarr; Asset
            </button>
            <button type="button" role="tab" aria-selected={mode === 'binary'} onClick={() => { setMode('binary'); setError(''); setNotice(''); }}
              className={'flex min-h-[40px] items-center gap-1.5 rounded-lg px-3 text-xs font-semibold cursor-pointer ' + (mode === 'binary' ? 'bg-amber-500 text-slate-950 font-bold' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white')}>
              <Binary className="w-4 h-4" /> Binary
            </button>
            <button type="button" role="tab" aria-selected={mode === 'wasm'} onClick={() => { setMode('wasm'); setError(''); setNotice(''); }}
              className={'flex min-h-[40px] items-center gap-1.5 rounded-lg px-3 text-xs font-semibold cursor-pointer ' + (mode === 'wasm' ? 'bg-amber-500 text-slate-950 font-bold' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white')}>
              <Cpu className="w-4 h-4" /> WASM
            </button>
            <button type="button" role="tab" aria-selected={mode === 'logs'} onClick={() => { setMode('logs'); setError(''); setNotice(''); }}
              className={'flex min-h-[40px] items-center gap-1.5 rounded-lg px-3 text-xs font-semibold cursor-pointer ' + (mode === 'logs' ? 'bg-amber-500 text-slate-950 font-bold' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white')}>
              <Activity className="w-4 h-4" /> Logs &amp; Debug
            </button>
            <button type="button" role="tab" aria-selected={mode === 'guide'} onClick={() => { setMode('guide'); setError(''); setNotice(''); }}
              className={'flex min-h-[40px] items-center gap-1.5 rounded-lg px-3 text-xs font-semibold cursor-pointer ' + (mode === 'guide' ? 'bg-amber-500 text-slate-950 font-bold' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white')}>
              <Bot className="w-4 h-4" /> Qolbu AI
            </button>
          </div>
        </header>

        {mode === 'guide' ? (
          <Suspense fallback={<div className="p-6 text-xs text-slate-500">Loading Qolbu AI...</div>}>
            <GuideMcpPanel />
          </Suspense>
        ) : mode === 'logs' ? (
          <Suspense fallback={<div className="p-6 text-xs text-slate-500">Loading Logs &amp; Debug...</div>}>
            <LogsDebugPanel />
          </Suspense>
        ) : mode === 'pipeline' ? (
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1.1fr)_minmax(320px,0.9fr)]">
            <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#101725]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <GitBranch className="h-4 w-4 text-cyan-500" />
                  <h2 className="text-sm font-bold">Deterministic AI Production Pipeline &amp; Journal</h2>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={pipelineRunning}
                    onClick={() => {
                      const prompt = pipelinePrompt.trim() || 'Lantern guardian action RPG';
                      const plan = compileGameProductionRequest({ prompt, seed: 2026, platform: 'web' });
                      setPipelineCompiled(plan);
                      setError('');
                      setNotice(`Compiled ${plan.promptTasks.length} DAG tasks (${plan.assetGraph.nodes.length} nodes).`);
                    }}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <Sparkles className="h-3.5 w-3.5 text-amber-500" /> Plan DAG
                  </button>
                  {pipelineRunning ? (
                    <button
                      type="button"
                      onClick={() => pipelineAbortRef.current?.abort()}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-rose-600 px-3 text-xs font-bold text-white hover:bg-rose-500 cursor-pointer"
                    >
                      <Square className="h-3.5 w-3.5 fill-current" /> Cancel Run
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        const prompt = pipelinePrompt.trim() || 'Lantern guardian action RPG';
                        const plan = compileGameProductionRequest({ prompt, seed: 2026, platform: 'web' });
                        setPipelineCompiled(plan);
                        const controller = new AbortController();
                        pipelineAbortRef.current = controller;
                        setPipelineRunning(true);
                        setError('');
                        setNotice('Executing production pipeline journal…');
                        void executeProductionPipeline(plan, { signal: controller.signal, maxAttempts: 2 })
                          .then((report) => {
                            setPipelineReport(report);
                            if (report.ok) {
                              setNotice(
                                `Pipeline completed (${report.completedCount}/${report.records.length} tasks) · Replay verified (${report.events.length} events).`
                              );
                            } else {
                              setError(`Pipeline finished with status: ${report.error ?? 'INCOMPLETE'}`);
                            }
                          })
                          .finally(() => {
                            setPipelineRunning(false);
                            pipelineAbortRef.current = null;
                          });
                      }}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-xs font-bold text-white hover:bg-emerald-500 cursor-pointer"
                    >
                      <Play className="h-3.5 w-3.5 fill-current" /> Execute Journal
                    </button>
                  )}
                </div>
              </div>

              <textarea
                aria-label="Production pipeline concept prompt"
                rows={4}
                maxLength={4000}
                value={pipelinePrompt}
                onChange={(event) => setPipelinePrompt(event.target.value)}
                className="w-full resize-y rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs leading-relaxed text-slate-900 dark:border-slate-800 dark:bg-[#090d16] dark:text-slate-100"
              />

              {pipelineCompiled && (
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 text-xs">
                  <div className="rounded-xl bg-slate-50 p-2.5 dark:bg-slate-950">
                    <div className="text-[10px] text-slate-500">INTENT</div>
                    <div className="font-mono font-semibold uppercase">{pipelineCompiled.concept.intent}</div>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-2.5 dark:bg-slate-950">
                    <div className="text-[10px] text-slate-500">DAG TASKS</div>
                    <div className="font-mono font-semibold">{pipelineCompiled.promptTasks.length}</div>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-2.5 dark:bg-slate-950">
                    <div className="text-[10px] text-slate-500">GRAPH NODES</div>
                    <div className="font-mono font-semibold">{pipelineCompiled.assetGraph.nodes.length}</div>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-2.5 dark:bg-slate-950">
                    <div className="text-[10px] text-slate-500">REPLAY</div>
                    <div className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                      {pipelineReport ? (pipelineReport.replayVerified ? 'VERIFIED' : 'FAILED') : 'PENDING'}
                    </div>
                  </div>
                </div>
              )}

              {pipelineReport && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold">Journal Tasks ({pipelineReport.completedCount}/{pipelineReport.records.length})</span>
                    <button
                      type="button"
                      onClick={() => downloadText(`${pipelineReport.runId}_journal.json`, JSON.stringify(pipelineReport.events, null, 2), 'application/json')}
                      className="inline-flex min-h-8 items-center gap-1 rounded border border-slate-300 px-2 text-[11px] dark:border-slate-700 cursor-pointer"
                    >
                      <Download className="h-3 w-3" /> Export Journal
                    </button>
                  </div>
                  <div className="max-h-72 space-y-1.5 overflow-y-auto pr-1">
                    {pipelineReport.records.map((rec) => (
                      <div key={rec.taskId} className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-950">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate font-mono font-semibold">{rec.target}</span>
                          <span className="shrink-0 rounded bg-slate-200 px-1.5 py-0.5 font-mono text-[10px] uppercase dark:bg-slate-800">
                            {rec.kind} · {rec.status}
                          </span>
                        </div>
                        {rec.artifactRefs.length > 0 && (
                          <div className="mt-1 truncate font-mono text-[10px] text-emerald-700 dark:text-emerald-300">
                            {rec.artifactRefs[0]}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <aside className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#101725]">
              <h3 className="text-sm font-semibold">Event Log &amp; Diagnostics</h3>
              <pre className="max-h-[420px] flex-1 overflow-auto rounded-xl bg-[#070b12] p-3 font-mono text-[11px] text-slate-300">
                {pipelineReport
                  ? pipelineReport.events
                      .map((ev) => `#${ev.sequence} ${ev.type}${('taskId' in ev && ev.taskId) ? ` [${ev.taskId}]` : ''}`)
                      .join('\n')
                  : pipelineCompiled
                    ? JSON.stringify({ assumptions: pipelineCompiled.assumptions, diagnostics: pipelineCompiled.diagnostics }, null, 2)
                    : 'Run Plan DAG or Execute Journal to inspect deterministic pipeline events.'}
              </pre>
            </aside>
          </div>
        ) : mode === 'image_asset' ? (
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1.15fr)_minmax(300px,0.85fr)]">
            <div className="flex flex-col gap-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#101725] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ImageIcon className="h-4 w-4 text-emerald-500" />
                  <h2 className="text-sm font-bold">MungilLang Image &rarr; Game Asset Compiler</h2>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => generateSampleForRole()}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 text-xs font-semibold cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <Sparkles className="h-3.5 w-3.5 text-amber-500" /> Sample SVG
                  </button>
                  <button
                    type="button"
                    onClick={() => imgFileInputRef.current?.click()}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-amber-500 px-3 text-xs font-bold text-slate-950 cursor-pointer hover:bg-amber-400"
                  >
                    <FileUp className="h-3.5 w-3.5" /> Upload PNG / WEBP / SVG
                  </button>
                  <input
                    ref={imgFileInputRef}
                    className="sr-only"
                    type="file"
                    accept=".png,.webp,.svg,image/png,image/webp,image/svg+xml"
                    onChange={(event) => { void handleImageAssetUpload(event.currentTarget.files?.[0]); event.currentTarget.value = ''; }}
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <label className="flex flex-col gap-1 text-xs">
                  <span className="font-semibold text-slate-600 dark:text-slate-400">Target Asset Role</span>
                  <select
                    aria-label="Target Asset Role"
                    value={imgRole}
                    onChange={(event) => {
                      const nextRole = event.target.value as MungilImageAssetRole;
                      setImgRole(nextRole);
                      if (imgSourceBytes && imgSourceName) {
                        compileImageBytesWithMungil(imgSourceBytes, imgSourceName, nextRole);
                      }
                    }}
                    className="min-h-[38px] rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#090d16] px-2.5 text-xs"
                  >
                    {MUNGIL_IMAGE_ROLES.map((r) => (
                      <option key={r} value={r}>{r.toUpperCase()}</option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-1 text-xs">
                  <span className="font-semibold text-slate-600 dark:text-slate-400">Device Tier Cap</span>
                  <select
                    aria-label="Device Tier Cap"
                    value={String(imgTierOverride)}
                    onChange={(event) => {
                      const v = event.target.value === 'auto' ? 'auto' : (Number(event.target.value) as AssetDeviceTier);
                      setImgTierOverride(v);
                      if (imgSourceBytes && imgSourceName) {
                        compileImageBytesWithMungil(imgSourceBytes, imgSourceName, imgRole, imgIncludeStates, imgFriendlyNpc, v);
                      }
                    }}
                    className="min-h-[38px] rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#090d16] px-2.5 text-xs"
                  >
                    <option value="0">Tier 0 (256px / 8MB Pool)</option>
                    <option value="1">Tier 1 (512px)</option>
                    <option value="2">Tier 2 (1024px)</option>
                    <option value="auto">Auto Detect</option>
                  </select>
                </label>

                <div className="flex flex-col justify-end gap-1.5 text-xs">
                  <label className="inline-flex cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      checked={imgIncludeStates}
                      onChange={(event) => {
                        const checked = event.target.checked;
                        setImgIncludeStates(checked);
                        if (imgSourceBytes && imgSourceName) {
                          compileImageBytesWithMungil(imgSourceBytes, imgSourceName, imgRole, checked, imgFriendlyNpc);
                        }
                      }}
                      className="h-4 w-4 accent-emerald-500"
                    />
                    <span>Movement States</span>
                  </label>
                  {imgRole === 'npc' && (
                    <label className="inline-flex cursor-pointer items-center gap-2">
                      <input
                        type="checkbox"
                        checked={imgFriendlyNpc}
                        onChange={(event) => {
                          const friendly = event.target.checked;
                          setImgFriendlyNpc(friendly);
                          if (imgSourceBytes && imgSourceName) {
                            compileImageBytesWithMungil(imgSourceBytes, imgSourceName, imgRole, imgIncludeStates, friendly);
                          }
                        }}
                        className="h-4 w-4 accent-cyan-500"
                      />
                      <span>Friendly Companion</span>
                    </label>
                  )}
                </div>
              </div>

              {imgCompiledPkg ? (
                <div className="space-y-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#090d16] p-3">
                  <div className="flex flex-wrap items-center gap-4">
                    {imgPreviewUrl && (
                      <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-300 dark:border-slate-700 bg-[#070b12]">
                        <img src={imgPreviewUrl} alt={imgCompiledPkg.assetId} className="max-h-full max-w-full object-contain" />
                      </div>
                    )}
                    <dl className="grid flex-1 grid-cols-2 gap-x-4 gap-y-1.5 text-xs sm:grid-cols-3">
                      <div><dt className="text-[10px] text-slate-500">FORMAT / TIER</dt><dd className="font-mono font-semibold">{imgCompiledPkg.sourceFormat.toUpperCase()} · T{imgCompiledPkg.tier}</dd></div>
                      <div><dt className="text-[10px] text-slate-500">TARGET SIZE</dt><dd className="font-mono font-semibold">{imgCompiledPkg.targetDimensions.width}x{imgCompiledPkg.targetDimensions.height}</dd></div>
                      <div><dt className="text-[10px] text-slate-500">SLICE GRID</dt><dd className="font-mono font-semibold">{imgCompiledPkg.sliceGrid.columns}x{imgCompiledPkg.sliceGrid.rows} ({imgCompiledPkg.sliceGrid.frameWidth}px)</dd></div>
                      <div><dt className="text-[10px] text-slate-500">LIVE SLOT</dt><dd className="font-mono font-semibold text-cyan-600 dark:text-cyan-300">{imgCompiledPkg.recommendedSlot}</dd></div>
                      <div><dt className="text-[10px] text-slate-500">MOBILE BUDGET</dt><dd className="font-mono font-semibold text-emerald-600 dark:text-emerald-300">{imgCompiledPkg.unifiedContract.passesMobileBudget ? 'PASS' : 'OVER'}</dd></div>
                      <div><dt className="text-[10px] text-slate-500">VM STATUS</dt><dd className="font-mono font-semibold">{imgCompiledPkg.vmResult.trap} ({imgCompiledPkg.vmResult.steps}s)</dd></div>
                      {imgBundleInfo && (
                        <>
                          <div className="col-span-2 sm:col-span-3">
                            <dt className="text-[10px] text-slate-500">LAZY ASSET KEY / ATLAS</dt>
                            <dd className="truncate font-mono text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                              {imgBundleInfo.assetKey} · {imgBundleInfo.atlasFrames} atlas frame{imgBundleInfo.atlasFrames === 1 ? '' : 's'}
                            </dd>
                          </div>
                        </>
                      )}
                    </dl>
                  </div>

                  {imgCompiledPkg.movementAnimations.length > 0 && (
                    <div>
                      <div className="mb-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                        Compiled Movement State Clips ({imgCompiledPkg.movementAnimations.length})
                      </div>
                      <div className="grid max-h-48 gap-1.5 overflow-y-auto sm:grid-cols-2">
                        {imgCompiledPkg.movementAnimations.map((clip) => (
                          <div key={clip.state} className="flex items-center justify-between rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#101725] px-2.5 py-1.5 text-[11px]">
                            <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">{clip.state}</span>
                            <span className="font-mono text-slate-500">{clip.frameCount}f · {clip.fps}fps · {clip.loop ? 'loop' : `${clip.durationSec}s`}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => { void applyCompiledImageToRuntime(); }}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white cursor-pointer hover:bg-emerald-500"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" /> Apply to Live Slot
                    </button>
                    <button
                      type="button"
                      onClick={loadCompiledImageScriptIntoMungil}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 text-xs font-semibold cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <Terminal className="h-3.5 w-3.5 text-emerald-500" /> Open in Mungil
                    </button>
                    <button
                      type="button"
                      onClick={() => downloadText(`${imgCompiledPkg.assetId}_${imgCompiledPkg.role}.mg`, imgCompiledPkg.mungilSource)}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 text-xs cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5" /> .mg
                    </button>
                    <button
                      type="button"
                      onClick={() => downloadText(`${imgCompiledPkg.assetId}_${imgCompiledPkg.role}.mungil.json`, JSON.stringify({
                        schemaVersion: imgCompiledPkg.schemaVersion,
                        role: imgCompiledPkg.role,
                        recommendedSlot: imgCompiledPkg.recommendedSlot,
                        targetDimensions: imgCompiledPkg.targetDimensions,
                        sliceGrid: imgCompiledPkg.sliceGrid,
                        atlas: imgCompiledPkg.atlas,
                        runtimeHints: imgCompiledPkg.runtimeHints,
                        movementAnimations: imgCompiledPkg.movementAnimations,
                        unifiedContract: imgCompiledPkg.unifiedContract,
                        packageChecksum: imgCompiledPkg.packageChecksum,
                      }, null, 2), 'application/json')}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 text-xs cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5" /> Spec JSON
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex min-h-[240px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-6 text-center">
                  <ImageIcon className="h-8 w-8 text-slate-400" />
                  <p className="mt-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Upload PNG, WEBP, or SVG — or click Sample SVG to compile via MungilLang.
                  </p>
                </div>
              )}
            </div>

            <aside className="flex flex-col gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#101725] p-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold">Generated Mungil (.mg)</h3>
                <span className="font-mono text-[11px] text-emerald-600 dark:text-emerald-300">
                  {imgCompiledPkg ? `${imgCompiledPkg.mungilCompile.assembly?.instructions.length ?? 0}w MBIN2` : 'READY'}
                </span>
              </div>
              <pre className="min-h-[320px] flex-1 overflow-auto rounded-xl bg-[#070b12] p-3 font-mono text-[11px] leading-5 text-slate-200">
                {imgCompiledPkg?.mungilSource ?? '// Compiled MungilLang (.mg) asset & movement state controller will appear here.'}
              </pre>
            </aside>
          </div>
        ) : mode === 'binary' ? (
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1.35fr)_minmax(260px,0.65fr)]">
            <div className="flex min-h-[420px] flex-col overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#101725]">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 p-3">
                <div className="flex min-w-0 items-center gap-2"><Binary className="h-4 w-4 text-cyan-500" /><span className="truncate text-sm font-semibold">{fileName || 'Binary Inspector'}</span></div>
                <button type="button" onClick={() => fileInputRef.current?.click()} className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-amber-500 px-3 text-xs font-bold text-slate-950 hover:bg-amber-400 cursor-pointer"><FileUp className="h-4 w-4" /> Open</button>
                <input ref={fileInputRef} className="sr-only" type="file" accept=".bin,.dat,.rom,.wasm,.bytes,application/octet-stream" onChange={(event) => { void handleFile(event.currentTarget.files?.[0]); event.currentTarget.value = ''; }} />
              </div>
              {bytes ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 px-3 py-2 text-[11px] text-slate-500 dark:text-slate-400">
                    <span>{formatBytes(bytes.length)}</span>
                    <span>0x{offset.toString(16).toUpperCase().padStart(8, '0')}</span>
                  </div>
                  <div className="min-h-[300px] flex-1 overflow-auto bg-[#070b12] p-3 font-mono text-[11px] leading-6 text-slate-200">
                    <div className="grid min-w-[560px] grid-cols-[88px_1fr_150px] gap-3 border-b border-slate-800 pb-2 text-slate-500">
                      <span>OFFSET</span><span>HEX</span><span>ASCII</span>
                    </div>
                    {Array.from({ length: Math.ceil(visibleBytes.length / 16) }, (_, row) => {
                      const line = visibleBytes.slice(row * 16, row * 16 + 16);
                      const hex = line.map((value) => value.toString(16).padStart(2, '0')).join(' ');
                      const ascii = line.map((value) => (value >= 32 && value <= 126 ? String.fromCharCode(value) : '·')).join('');
                      return (
                        <div key={row} className="grid min-w-[560px] grid-cols-[88px_1fr_150px] gap-3 border-b border-slate-800/40 py-0.5">
                          <span className="text-blue-300">{(offset + row * 16).toString(16).toUpperCase().padStart(8, '0')}</span>
                          <span className="whitespace-pre text-slate-200">{hex}</span>
                          <span className="whitespace-pre text-emerald-300">{ascii}</span>
                        </div>
                      );
                    })}
                  </div>
                  <div className="flex items-center justify-between border-t border-slate-200 dark:border-slate-800 p-3">
                    <button type="button" disabled={offset === 0} onClick={() => setOffset(previousOffset)} className="min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 px-3 text-xs disabled:opacity-40 cursor-pointer">Prev</button>
                    <span className="text-[11px] text-slate-500">{Math.min(offset + HEX_PAGE_BYTES, bytes.length)} / {bytes.length}</span>
                    <button type="button" disabled={offset + HEX_PAGE_BYTES >= bytes.length} onClick={() => setOffset(nextOffset)} className="min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 px-3 text-xs disabled:opacity-40 cursor-pointer">Next</button>
                  </div>
                </>
              ) : (
                <div className="flex min-h-[340px] flex-1 flex-col items-center justify-center p-6 text-center">
                  <Binary className="h-9 w-9 text-slate-400" />
                  <p className="mt-3 text-sm font-semibold">Open a binary file</p>
                </div>
              )}
            </div>
            <aside className="flex flex-col gap-3">
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#101725] p-3">
                <h2 className="text-sm font-semibold">Hex Search</h2>
                <div className="mt-2 flex gap-2">
                  <input aria-label="Hexadecimal search pattern" value={searchTerm} maxLength={MAX_BINARY_SEARCH_INPUT_CHARS} onChange={(event) => setSearchTerm(event.target.value)} placeholder="DE AD BE EF" className="min-w-0 flex-1 min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#090d16] px-3 text-xs outline-none focus:border-cyan-500" />
                  <button type="button" disabled={!bytes} onClick={searchBytes} aria-label="Search bytes" className="min-h-[40px] rounded-lg bg-slate-200 dark:bg-slate-800 px-3 text-slate-800 dark:text-slate-200 disabled:opacity-40 cursor-pointer"><Search className="h-4 w-4" /></button>
                </div>
                <button type="button" disabled={!bytes} onClick={() => bytes && downloadText(fileName || 'binary-dump.txt', Array.from(bytes).map((value) => value.toString(16).padStart(2, '0')).join(' '))} className="mt-2 inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs disabled:opacity-40 cursor-pointer"><Download className="h-4 w-4" /> Export Hex</button>
              </div>
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#101725] p-3">
                <h2 className="text-sm font-semibold">Info</h2>
                <dl className="mt-2 space-y-1.5 text-xs">
                  <div className="flex justify-between gap-2"><dt className="text-slate-500">Name</dt><dd className="max-w-[65%] truncate text-right">{fileName || '—'}</dd></div>
                  <div className="flex justify-between gap-2"><dt className="text-slate-500">Size</dt><dd>{bytes ? formatBytes(bytes.length) : '—'}</dd></div>
                  <div className="flex justify-between gap-2"><dt className="text-slate-500">WASM</dt><dd>{wasmHeaderError ? 'No' : bytes ? 'Valid' : '—'}</dd></div>
                </dl>
              </div>
            </aside>
          </div>
        ) : mode === 'wasm' ? (
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1.35fr)_minmax(280px,0.65fr)]">
            <div className="flex min-h-[500px] flex-col overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#101725]">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 p-3">
                <div className="flex items-center gap-2"><FileCode2 className="h-4 w-4 text-cyan-500" /><span className="text-sm font-semibold">Source</span></div>
                <select aria-label="Source language" value={language} onChange={(event) => changeLanguage(event.target.value as 'wat' | 'c' | 'rust')} className="min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#090d16] px-3 text-xs">
                  <option value="wat">WAT</option><option value="c">C</option><option value="rust">Rust</option>
                </select>
              </div>
              <textarea aria-label="WebAssembly source editor" spellCheck={false} value={source} onChange={(event) => setSource(event.target.value)} className="min-h-[340px] flex-1 resize-y bg-[#070b12] p-4 font-mono text-xs leading-6 text-slate-200 outline-none focus:ring-1 focus:ring-inset focus:ring-cyan-500" />
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 dark:border-slate-800 p-3">
                <span className="text-[11px] text-slate-500">{source.length} chars</span>
                <div className="flex flex-wrap gap-2">
                  <button type="button" disabled={language !== 'wat' || isCompilingWat} onClick={() => { void compileWat(); }} className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white disabled:opacity-40 cursor-pointer"><Cpu className="h-4 w-4" /> {isCompilingWat ? 'Compiling…' : 'Compile WAT'}</button>
                  <button type="button" onClick={() => { void copySource(); }} className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 px-3 text-xs cursor-pointer"><Copy className="h-4 w-4" /> Copy</button>
                  <button type="button" onClick={() => downloadText(language === 'wat' ? 'module.wat' : language === 'c' ? 'module.c' : 'module.rs', source, 'text/plain')} className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-amber-500 px-3 text-xs font-bold text-slate-950 cursor-pointer"><Download className="h-4 w-4" /> Save</button>
                </div>
              </div>
            </div>
            <aside className="flex flex-col gap-3">
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#101725] p-3">
                <div className="flex items-center justify-between gap-2"><h2 className="text-sm font-semibold">Validate .wasm</h2>{wasmStatus === 'valid' ? <CheckCircle2 className="h-4 w-4 text-emerald-500" /> : <Cpu className="h-4 w-4 text-slate-400" />}</div>
                <button type="button" onClick={() => fileInputRef.current?.click()} className="mt-2 inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-lg bg-amber-500 px-3 text-xs font-bold text-slate-950 cursor-pointer"><FileUp className="h-4 w-4" /> Load .wasm</button>
                <input ref={fileInputRef} className="sr-only" type="file" accept=".wasm,application/wasm" onChange={(event) => { void handleFile(event.currentTarget.files?.[0]); event.currentTarget.value = ''; }} />
                {fileName && <div className="mt-2 truncate text-[11px] text-slate-500">{fileName}</div>}
              </div>
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#101725] p-3">
                <h2 className="text-sm font-semibold">Exports</h2>
                <ul className="mt-2 space-y-1 text-xs">{wasmExports.length ? wasmExports.map((item) => <li key={item} className="rounded bg-slate-100 dark:bg-slate-950 px-2 py-1 font-mono">{item}</li>) : <li className="text-slate-500">None</li>}</ul>
              </div>
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#101725] p-3">
                <h2 className="text-sm font-semibold">Imports</h2>
                <ul className="mt-2 space-y-1 text-xs">{wasmImports.length ? wasmImports.map((item) => <li key={item} className="rounded bg-slate-100 dark:bg-slate-950 px-2 py-1 font-mono break-all">{item}</li>) : <li className="text-slate-500">None</li>}</ul>
              </div>
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#101725] p-3">
                <h2 className="text-sm font-semibold">Sections ({wasmSections.length})</h2>
                <ul className="mt-2 max-h-44 space-y-1 overflow-y-auto text-xs">
                  {wasmSections.length ? wasmSections.map((section) => (
                    <li key={section.offset} className="flex items-center justify-between gap-2 rounded bg-slate-100 dark:bg-slate-950 px-2 py-1">
                      <span className="min-w-0 truncate font-mono">{section.customName || section.name}</span>
                      <span className="shrink-0 text-[10px] text-slate-500">{formatBytes(section.size)}</span>
                    </li>
                  )) : <li className="text-slate-500">None</li>}
                </ul>
              </div>
            </aside>
          </div>
        ) : (
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1.3fr)_minmax(300px,0.7fr)]">
            <div className="flex min-h-[500px] flex-col overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#101725]">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 p-3">
                <div className="flex items-center gap-2">
                  <Terminal className="h-4 w-4 text-emerald-500" />
                  <span className="text-sm font-semibold">Mungil v{MUNGIL_LANG_VERSION}</span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Mungil dialect"
                    value={mungilDialect}
                    onChange={(event) => switchMungilDialect(event.target.value as MungilDialect)}
                    className="min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#090d16] px-3 text-xs"
                  >
                    <option value="mg">Mungil (.mg)</option>
                    <option value="mgasm">ASM (.mgasm)</option>
                  </select>
                  <select
                    aria-label="Mungil preset"
                    defaultValue=""
                    onChange={(event) => {
                      const id = event.target.value;
                      if (!id) return;
                      const list = mungilDialect === 'mg' ? MUNGIL_PRESET_PROGRAMS : ASM_PRESET_PROGRAMS;
                      const found = list.find((item) => item.id === id);
                      if (found) setMungilSource(found.source);
                    }}
                    className="min-h-[40px] max-w-[180px] rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#090d16] px-3 text-xs"
                  >
                    <option value="">Preset…</option>
                    {(mungilDialect === 'mg' ? MUNGIL_PRESET_PROGRAMS : ASM_PRESET_PROGRAMS).map((preset) => (
                      <option key={preset.id} value={preset.id}>{preset.title}</option>
                    ))}
                  </select>
                </div>
              </div>
              <textarea
                aria-label="Mungil source editor"
                spellCheck={false}
                maxLength={MAX_MUNGIL_SOURCE_CHARS}
                value={mungilSource}
                onChange={(event) => setMungilSource(event.target.value)}
                className="min-h-[320px] flex-1 resize-y bg-[#070b12] p-4 font-mono text-xs leading-6 text-slate-200 outline-none focus:ring-1 focus:ring-inset focus:ring-emerald-500"
              />
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 dark:border-slate-800 p-3">
                <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-400">
                  {mungilDialect === 'mg' && (
                    <label className="inline-flex cursor-pointer items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={mungilOptimize}
                        onChange={(event) => setMungilOptimize(event.target.checked)}
                        className="h-4 w-4 accent-emerald-500"
                      />
                      Optimize
                    </label>
                  )}
                  <label className="inline-flex items-center gap-1.5">
                    <span>Steps</span>
                    <input
                      aria-label="Step gas budget"
                      type="number"
                      min={1}
                      max={MAX_MUNGIL_IR_STEPS}
                      value={mungilMaxSteps}
                      onChange={(event) => setMungilMaxSteps(Number(event.target.value) || 512)}
                      className="h-9 w-20 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#090d16] px-2 text-xs text-slate-900 dark:text-slate-200"
                    />
                  </label>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={compileAndRunMungil}
                    className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-500 cursor-pointer"
                  >
                    <Play className="h-4 w-4" /> Run
                  </button>
                  {activeMbin2Assembly && activeMbin2Assembly.binaryBytes.byteLength > 0 && (
                    <>
                      <button
                        type="button"
                        onClick={() => downloadBytes('program.mbin2', activeMbin2Assembly.binaryBytes)}
                        className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 px-3 text-xs cursor-pointer"
                      >
                        <Download className="h-4 w-4" /> .mbin2
                      </button>
                      <button
                        type="button"
                        onClick={() => inspectCompiledBinary(activeMbin2Assembly.binaryBytes, 'program.mbin2')}
                        className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 px-3 text-xs cursor-pointer"
                      >
                        <Binary className="h-4 w-4" /> Inspect
                      </button>
                    </>
                  )}
                </div>
              </div>
              {mungilDiagText && (
                <pre className={'max-h-36 overflow-auto border-t border-slate-200 dark:border-slate-800 p-3 font-mono text-[11px] ' + (mungilCompileRes?.ok ? 'bg-amber-950/80 text-amber-200' : 'bg-rose-950/80 text-rose-200')}>
                  {mungilDiagText}
                </pre>
              )}
            </div>

            <aside className="flex flex-col gap-3">
              <div className="flex flex-wrap rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#101725] p-1" role="tablist" aria-label="Compiler output view">
                {(['exec', 'ir', 'bundle', 'asm', 'wat', 'c99'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    role="tab"
                    aria-selected={mungilOutputTab === tab}
                    onClick={() => setMungilOutputTab(tab)}
                    className={'flex min-h-[38px] flex-1 items-center justify-center rounded-lg px-2 text-xs font-semibold uppercase cursor-pointer ' +
                      (mungilOutputTab === tab ? 'bg-slate-200 dark:bg-slate-800 text-emerald-700 dark:text-emerald-300' : 'text-slate-500 dark:text-slate-400')}
                  >
                    {tab === 'bundle' ? 'fn/json' : tab}
                  </button>
                ))}
              </div>

              {mungilOutputTab === 'exec' && (
                <div className="space-y-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#101725] p-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm font-semibold">Output</h2>
                    <span className="rounded bg-slate-100 dark:bg-slate-950 px-2 py-0.5 font-mono text-[11px] text-emerald-700 dark:text-emerald-300">
                      {mungilVmRes?.trap ?? mungilIrRes?.trap ?? 'IDLE'}
                    </span>
                  </div>
                  {(mungilVmRes || mungilIrRes) ? (
                    <>
                      <dl className="grid grid-cols-2 gap-2 text-xs">
                        <div className="rounded bg-slate-50 dark:bg-slate-950 p-2">
                          <dt className="text-[10px] text-slate-500">STEPS / GAS</dt>
                          <dd className="font-mono font-semibold">
                            {mungilVmRes?.steps ?? mungilIrRes?.steps ?? 0}
                            {mungilVmDiag ? ` (${mungilVmDiag.gasUtilizationPct}%)` : ''}
                          </dd>
                        </div>
                        <div className="rounded bg-slate-50 dark:bg-slate-950 p-2">
                          <dt className="text-[10px] text-slate-500">YAW / RET</dt>
                          <dd className="font-mono font-semibold">
                            {mungilIrRes?.returnValue !== null && mungilIrRes?.returnValue !== undefined
                              ? `${mungilIrRes.returnValue} (${mungilIrRes.yawDeg}°)`
                              : `${mungilVmRes?.yawDeg ?? mungilIrRes?.yawDeg ?? 0}°`}
                          </dd>
                        </div>
                        {mungilVmDiag && (
                          <>
                            <div className="rounded bg-slate-50 dark:bg-slate-950 p-2">
                              <dt className="text-[10px] text-slate-500">MEM R / W</dt>
                              <dd className="font-mono font-semibold">
                                {mungilVmDiag.memoryReads} / {mungilVmDiag.memoryWrites}
                              </dd>
                            </div>
                            <div className="rounded bg-slate-50 dark:bg-slate-950 p-2">
                              <dt className="text-[10px] text-slate-500">BRANCH / LOOP</dt>
                              <dd className="font-mono font-semibold">
                                {mungilVmDiag.branchCount} / {mungilVmDiag.backwardJumps}
                              </dd>
                            </div>
                          </>
                        )}
                      </dl>
                      {mungilTrapLoc && (
                        <div className="rounded bg-rose-950/60 px-2.5 py-1.5 font-mono text-[11px] text-rose-200">
                          {mungilTrapLoc}
                        </div>
                      )}
                      {mungilVmRes && (
                        <div className="grid grid-cols-4 gap-1 font-mono text-[10px]">
                          {mungilVmRes.registers.map((val, idx) => (
                            <div key={idx} className={'rounded px-1.5 py-1 ' + (val !== 0 ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200' : 'bg-slate-100 dark:bg-slate-950 text-slate-500')}>
                              R{idx}:{val}
                            </div>
                          ))}
                        </div>
                      )}
                      <pre className="max-h-36 overflow-auto rounded bg-[#070b12] p-2 font-mono text-[11px] text-slate-300">
                        {(mungilVmRes?.log ?? mungilIrRes?.log ?? []).join('\n') || 'No events'}
                      </pre>
                    </>
                  ) : (
                    <p className="text-xs text-slate-500">Run a program to inspect registers and output.</p>
                  )}
                </div>
              )}

              {mungilOutputTab === 'ir' && (
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#101725] p-3">
                  <h2 className="text-sm font-semibold">Typed IR ({mungilIrSnapshot?.irVersion ?? 'v1'})</h2>
                  <pre className="mt-2 max-h-[380px] overflow-auto rounded bg-[#070b12] p-2 font-mono text-[11px] text-slate-300">
                    {mungilIrSnapshot
                      ? mungilIrSnapshot.functions
                          .map((fn) => `fn ${fn.name}(${fn.params.map((p) => `${p.name}: ${p.type}`).join(', ')}) -> ${fn.returnType}\n` + fn.instrs.map((ins) => `  ${JSON.stringify(ins)}`).join('\n'))
                          .join('\n\n')
                      : 'Compile to inspect Typed IR.'}
                  </pre>
                </div>
              )}

              {mungilOutputTab === 'asm' && (
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#101725] p-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm font-semibold">MBIN2 ASM</h2>
                    {activeMbin2Assembly && (
                      <span className="font-mono text-[11px] text-slate-500">{activeMbin2Assembly.instructions.length}w</span>
                    )}
                  </div>
                  <pre className="mt-2 max-h-[380px] overflow-auto rounded bg-[#070b12] p-2 font-mono text-[11px] text-slate-300">
                    {activeDisassembly || mungilCompileRes?.asmSource || 'Compile to view disassembly.'}
                  </pre>
                </div>
              )}

              {mungilOutputTab === 'wat' && (
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#101725] p-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm font-semibold">Generated WAT</h2>
                    {mungilWatText && (
                      <button type="button" onClick={openWatInWasmTab} className="rounded border border-slate-300 dark:border-slate-700 px-2 py-1 text-[11px] text-cyan-600 dark:text-blue-300 cursor-pointer">
                        Open in WASM
                      </button>
                    )}
                  </div>
                  <pre className="mt-2 max-h-[380px] overflow-auto rounded bg-[#070b12] p-2 font-mono text-[11px] text-slate-300">
                    {mungilWatText || 'Compile to generate WAT.'}
                  </pre>
                </div>
              )}

              {mungilOutputTab === 'c99' && (
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#101725] p-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm font-semibold">Generated C99</h2>
                    {mungilC99Text && (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            void navigator.clipboard?.writeText(mungilC99Text).then(
                              () => setNotice('Copied C99 source to clipboard.'),
                              () => setError('Clipboard unavailable.')
                            );
                          }}
                          className="inline-flex min-h-8 items-center gap-1 rounded border border-slate-300 dark:border-slate-700 px-2 py-1 text-[11px] text-slate-700 dark:text-slate-200 cursor-pointer"
                        >
                          <Copy className="h-3 w-3" /> Copy
                        </button>
                        <button
                          type="button"
                          onClick={() => downloadText('mungil_program.c', mungilC99Text, 'text/x-csrc')}
                          className="inline-flex min-h-8 items-center gap-1 rounded border border-slate-300 dark:border-slate-700 px-2 py-1 text-[11px] text-cyan-600 dark:text-blue-300 cursor-pointer"
                        >
                          <Download className="h-3 w-3" /> .c
                        </button>
                      </div>
                    )}
                  </div>
                  <pre className="mt-2 max-h-[380px] overflow-auto rounded bg-[#070b12] p-2 font-mono text-[11px] text-slate-300">
                    {mungilC99Text || 'Compile to generate C99.'}
                  </pre>
                </div>
              )}
              {mungilOutputTab === 'bundle' && (
                <div className="space-y-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#101725] p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-sm font-semibold">Typed Functions &amp; Serialization</h2>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        disabled={mungilDialect !== 'mg'}
                        onClick={() => {
                          const report = verifyTypedBundleRoundTrip(mungilSource, {
                            optimize: mungilOptimize,
                            maxSteps: Math.max(1, Math.min(MAX_MUNGIL_IR_STEPS, Math.floor(mungilMaxSteps || 512))),
                          });
                          setMungilRoundTrip(report);
                          if (report.ok) {
                            setNotice(`Typed bundle round-trip verified (${report.functionCount} fn · ${formatBytes(report.bundleBytes)} · checksum ${report.checksum}).`);
                            setError('');
                          } else {
                            setError(`Round-trip verification failed: ${report.reason}`);
                          }
                        }}
                        className="inline-flex min-h-8 items-center gap-1 rounded bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white disabled:opacity-40 cursor-pointer"
                      >
                        <ShieldCheck className="h-3.5 w-3.5" /> Verify Round-Trip
                      </button>
                      {mungilBundleJson && (
                        <button
                          type="button"
                          onClick={() => downloadText(`${mungilBundle?.moduleName ?? 'mungil'}.mgbundle.json`, mungilBundleJson, 'application/json')}
                          className="inline-flex min-h-8 items-center gap-1 rounded border border-slate-300 dark:border-slate-700 px-2 py-1 text-[11px] text-cyan-600 dark:text-blue-300 cursor-pointer"
                        >
                          <Download className="h-3 w-3" /> .json
                        </button>
                      )}
                    </div>
                  </div>

                  {mungilBundle ? (
                    <>
                      <dl className="grid grid-cols-2 gap-2 text-xs">
                        <div className="rounded bg-slate-50 dark:bg-slate-950 p-2">
                          <dt className="text-[10px] text-slate-500">CHECKSUM / VER</dt>
                          <dd className="font-mono font-semibold">{mungilBundle.checksum} · v{mungilBundle.bundleVersion}</dd>
                        </div>
                        <div className="rounded bg-slate-50 dark:bg-slate-950 p-2">
                          <dt className="text-[10px] text-slate-500">MGC1 vs MBIN2</dt>
                          <dd className="font-mono font-semibold">
                            {mungilBundle.sizeReport
                              ? `${mungilBundle.sizeReport.mgc1Bytes}B / ${mungilBundle.sizeReport.mbin2Bytes}B (-${mungilBundle.sizeReport.savingsPercent}%)`
                              : 'IR-only'}
                          </dd>
                        </div>
                      </dl>

                      <div className="space-y-1">
                        {mungilBundle.functions.map((fn) => (
                          <div key={fn.name} className="flex items-center justify-between gap-2 rounded bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 font-mono text-[11px]">
                            <span className="truncate text-slate-800 dark:text-slate-100">{fn.signatureText}</span>
                            <span className="shrink-0 text-[10px] text-slate-500">
                              {fn.instructionCount} ops · {fn.tempCount} tmp
                            </span>
                          </div>
                        ))}
                      </div>

                      {mungilRoundTrip && (
                        <div className={'rounded-lg px-2.5 py-2 font-mono text-[11px] ' + (mungilRoundTrip.ok ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' : 'bg-rose-500/15 text-rose-700 dark:text-rose-300')}>
                          {mungilRoundTrip.reason} · MGC1={mungilRoundTrip.mgc1Verified ? 'MATCH' : 'N/A'} · steps={mungilRoundTrip.restoredExec?.steps ?? 0}
                        </div>
                      )}

                      <pre className="max-h-56 overflow-auto rounded bg-[#070b12] p-2 font-mono text-[10px] text-slate-300">
                        {mungilBundleJson}
                      </pre>
                    </>
                  ) : (
                    <p className="text-xs text-slate-500">Run a .mg program to serialize typed function signatures and MGC1 bundle.</p>
                  )}
                </div>
              )}
            </aside>
          </div>
        )}

        {(error || notice) && (
          <div role={error ? 'alert' : 'status'} className={'rounded-xl border p-3 text-xs ' + (error ? 'border-rose-300 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-950/30 text-rose-800 dark:text-rose-200' : 'border-emerald-300 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-950/20 text-emerald-800 dark:text-emerald-200')}>
            {error || notice}
          </div>
        )}
      </div>
    </section>
  );
}
