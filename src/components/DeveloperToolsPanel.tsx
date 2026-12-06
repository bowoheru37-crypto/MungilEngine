import React, { useMemo, useRef, useState } from 'react';
import { validateWasmInWorker } from '../engine/wasm/validateInWorker';
import { compileWatInWorker } from '../engine/wasm/compileWatInWorker';
import type { WasmSectionSummary } from '../engine/wasm/moduleInspector';
import {
  findBytePattern,
  MAX_BINARY_SEARCH_INPUT_CHARS,
  parseHexBytePattern,
} from '../engine/binarySearch';
import {
  AlertTriangle, Binary, CheckCircle2, Code2, Copy, Cpu, Download,
  FileCode2, FileUp, Search, ShieldCheck,
} from 'lucide-react';

type ToolMode = 'binary' | 'wasm';
const MAX_FILE_BYTES = 8 * 1024 * 1024;
const HEX_PAGE_BYTES = 512;

function formatBytes(value: number): string {
  if (value < 1024) return value + ' B';
  if (value < 1024 * 1024) return (value / 1024).toFixed(1) + ' KB';
  return (value / (1024 * 1024)).toFixed(2) + ' MB';
}

function downloadText(name: string, content: string, type = 'text/plain'): void {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

function downloadBytes(name: string, bytes: Uint8Array): void {
  const url = URL.createObjectURL(new Blob([bytes.slice().buffer as ArrayBuffer], { type: 'application/wasm' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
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
  const [mode, setMode] = useState<ToolMode>('binary');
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
  const fileInputRef = useRef<HTMLInputElement>(null);

  const visibleBytes = useMemo(() => {
    if (!bytes) return [];
    const start = Math.max(0, Math.min(bytes.length, offset));
    return Array.from(bytes.slice(start, start + HEX_PAGE_BYTES));
  }, [bytes, offset]);

  const wasmHeaderError = useMemo(() => bytes ? describeWasm(bytes) : null, [bytes]);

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
          setNotice('Modul berhasil divalidasi di Web Worker. Modul tidak di-instantiate atau dijalankan.');
        } catch (caught) {
          setWasmStatus('invalid');
          setError('Validasi modul gagal: ' + (caught instanceof Error ? caught.message.slice(0, 180) : 'WASM_COMPILE_FAILED'));
        }
      } else {
        setNotice('File dimuat secara lokal. Konten tidak dikirim ke server atau dieksekusi.');
      }
    } catch {
      setError('File tidak dapat dibaca oleh browser.');
    }
  };

  const searchBytes = () => {
    if (!bytes || !searchTerm.trim()) return;
    const pattern = parseHexBytePattern(searchTerm);
    if (!pattern) {
      setError('Format hexadecimal tidak valid. Gunakan byte berpasangan, misalnya DE AD BE EF (maksimal 256 byte).');
      return;
    }
    const found = findBytePattern(bytes, pattern);
    if (found < 0) {
      setError('Pola tidak ditemukan.');
      return;
    }
    setError('');
    setOffset(Math.floor(found / HEX_PAGE_BYTES) * HEX_PAGE_BYTES);
    setNotice('Pola ditemukan pada offset 0x' + found.toString(16).toUpperCase() + '.');
  };

  const changeLanguage = (next: 'wat' | 'c' | 'rust') => {
    setLanguage(next);
    setSource(next === 'wat' ? DEFAULT_WAT : next === 'c' ? DEFAULT_C :
      '/// Portable Rust source for a future WASM build target\n#[no_mangle]\npub extern "C" fn mungil_add(a: i32, b: i32) -> i32 {\n    a + b\n}\n');
  };

  const copySource = async () => {
    try {
      await navigator.clipboard.writeText(source);
      setNotice('Source disalin ke clipboard.');
    } catch {
      setError('Clipboard tidak tersedia. Pilih dan salin source secara manual.');
    }
  };

  const compileWat = async () => {
    if (language !== 'wat') {
      setError('Compiler saat ini hanya tersedia untuk WAT. Source C dan Rust tetap dapat disunting dan disimpan.');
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
      setNotice('WAT berhasil dikompilasi menjadi module.wasm (' + formatBytes(result.bytes.byteLength) + '). File disimpan lokal dan tidak dijalankan.');
    } catch (caught) {
      setError('WAT compile failed: ' + (caught instanceof Error ? caught.message.slice(0, 220) : 'WAT_COMPILE_FAILED'));
    } finally {
      setIsCompilingWat(false);
    }
  };

  const nextOffset = Math.min(Math.max(0, (bytes?.length ?? 0) - 1), offset + HEX_PAGE_BYTES);
  const previousOffset = Math.max(0, offset - HEX_PAGE_BYTES);

  return (
    <section className="h-full min-h-0 overflow-y-auto bg-[#080c14] p-3 text-slate-100 sm:p-5" aria-label="Web Binary and WebAssembly tools">
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-4">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-blue-300"><Code2 className="h-4 w-4" /><span className="text-[11px] font-bold uppercase tracking-[0.18em]">Developer Tools</span></div>
            <h1 className="mt-1 text-xl font-bold sm:text-2xl">Binary & WebAssembly</h1>
            <p className="mt-1 text-sm text-slate-400">Inspect binary data and prepare portable WebAssembly source in one workspace.</p>
          </div>
          <div className="flex rounded-xl border border-slate-800 bg-slate-900 p-1" role="tablist" aria-label="Developer tool">
            <button type="button" role="tab" aria-selected={mode === 'binary'} onClick={() => { setMode('binary'); setError(''); setNotice(''); }}
              className={'flex min-h-10 items-center gap-2 rounded-lg px-3 text-xs font-semibold ' + (mode === 'binary' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white')}>
              <Binary className="h-4 w-4" /> Web Binary
            </button>
            <button type="button" role="tab" aria-selected={mode === 'wasm'} onClick={() => { setMode('wasm'); setError(''); setNotice(''); }}
              className={'flex min-h-10 items-center gap-2 rounded-lg px-3 text-xs font-semibold ' + (mode === 'wasm' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white')}>
              <Cpu className="h-4 w-4" /> WebAssembly
            </button>
          </div>
        </header>

        {mode === 'binary' ? (
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1.35fr)_minmax(260px,0.65fr)]">
            <div className="flex min-h-[420px] flex-col overflow-hidden rounded-xl border border-slate-800 bg-slate-900/60">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 p-3">
                <div className="flex min-w-0 items-center gap-2"><Binary className="h-4 w-4 text-blue-300" /><span className="truncate text-sm font-semibold">{fileName || 'Binary inspector'}</span></div>
                <button type="button" onClick={() => fileInputRef.current?.click()} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-blue-600 px-3 text-xs font-semibold text-white hover:bg-blue-500"><FileUp className="h-4 w-4" /> Open binary</button>
                <input ref={fileInputRef} className="sr-only" type="file" accept=".bin,.dat,.rom,.wasm,.bytes,application/octet-stream" onChange={(event) => { void handleFile(event.currentTarget.files?.[0]); event.currentTarget.value = ''; }} />
              </div>
              {bytes ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-3 py-2 text-[11px] text-slate-400">
                    <span>{formatBytes(bytes.length)} · {bytes.length.toLocaleString('id-ID')} bytes</span>
                    <span>Offset 0x{offset.toString(16).toUpperCase().padStart(8, '0')}</span>
                  </div>
                  <div className="min-h-[300px] flex-1 overflow-auto bg-[#070b12] p-3 font-mono text-[11px] leading-6">
                    <div className="grid min-w-[560px] grid-cols-[88px_1fr_150px] gap-3 border-b border-slate-800 pb-2 text-slate-500">
                      <span>OFFSET</span><span>HEX BYTES</span><span>ASCII</span>
                    </div>
                    {Array.from({ length: Math.ceil(visibleBytes.length / 16) }, (_, row) => {
                      const line = visibleBytes.slice(row * 16, row * 16 + 16);
                      const hex = line.map((value) => value.toString(16).padStart(2, '0')).join(' ');
                      const ascii = line.map((value) => value >= 32 && value <= 126 ? String.fromCharCode(value) : '·').join('');
                      return <div key={row} className="grid min-w-[560px] grid-cols-[88px_1fr_150px] gap-3 border-b border-slate-800/40 py-0.5">
                        <span className="text-blue-300">{(offset + row * 16).toString(16).toUpperCase().padStart(8, '0')}</span>
                        <span className="whitespace-pre text-slate-200">{hex}</span>
                        <span className="whitespace-pre text-emerald-300">{ascii}</span>
                      </div>;
                    })}
                  </div>
                  <div className="flex items-center justify-between border-t border-slate-800 p-3">
                    <button type="button" disabled={offset === 0} onClick={() => setOffset(previousOffset)} className="min-h-10 rounded-lg border border-slate-700 px-3 text-xs disabled:opacity-40">Previous</button>
                    <span className="text-[11px] text-slate-500">{Math.min(offset + HEX_PAGE_BYTES, bytes.length).toLocaleString('id-ID')} / {bytes.length.toLocaleString('id-ID')}</span>
                    <button type="button" disabled={offset + HEX_PAGE_BYTES >= bytes.length} onClick={() => setOffset(nextOffset)} className="min-h-10 rounded-lg border border-slate-700 px-3 text-xs disabled:opacity-40">Next</button>
                  </div>
                </>
              ) : (
                <div className="flex min-h-[340px] flex-1 flex-col items-center justify-center p-6 text-center">
                  <Binary className="h-10 w-10 text-slate-600" />
                  <p className="mt-3 text-sm font-semibold">Open a binary file</p>
                  <p className="mt-1 max-w-sm text-xs text-slate-500">Inspect bytes, offsets and printable characters. Reads are bounded to 8 MB and processed locally.</p>
                </div>
              )}
            </div>
            <aside className="flex flex-col gap-3">
              <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
                <h2 className="text-sm font-semibold">Binary search</h2>
                <p className="mt-1 text-xs text-slate-500">Find a byte sequence using hexadecimal notation.</p>
                <div className="mt-3 flex gap-2">
                  <input aria-label="Hexadecimal search pattern" value={searchTerm} maxLength={MAX_BINARY_SEARCH_INPUT_CHARS} onChange={(event) => setSearchTerm(event.target.value)} placeholder="DE AD BE EF" className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs outline-none focus:border-blue-500" />
                  <button type="button" disabled={!bytes} onClick={searchBytes} aria-label="Search bytes" className="min-h-10 rounded-lg bg-slate-800 px-3 text-slate-200 disabled:opacity-40"><Search className="h-4 w-4" /></button>
                </div>
                <button type="button" disabled={!bytes} onClick={() => bytes && downloadText(fileName || 'binary-dump.txt', Array.from(bytes).map((value) => value.toString(16).padStart(2, '0')).join(' '))} className="mt-3 inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-lg border border-slate-700 text-xs disabled:opacity-40"><Download className="h-4 w-4" /> Export hex dump</button>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
                <h2 className="text-sm font-semibold">File information</h2>
                <dl className="mt-3 space-y-2 text-xs">
                  <div className="flex justify-between gap-2"><dt className="text-slate-500">Name</dt><dd className="max-w-[65%] truncate text-right">{fileName || '—'}</dd></div>
                  <div className="flex justify-between gap-2"><dt className="text-slate-500">Size</dt><dd>{bytes ? formatBytes(bytes.length) : '—'}</dd></div>
                  <div className="flex justify-between gap-2"><dt className="text-slate-500">Bytes</dt><dd>{bytes?.length.toLocaleString('id-ID') ?? '—'}</dd></div>
                  <div className="flex justify-between gap-2"><dt className="text-slate-500">WebAssembly</dt><dd>{wasmHeaderError ? 'No' : bytes ? 'Header valid' : '—'}</dd></div>
                </dl>
              </div>
              <div className="rounded-xl border border-amber-500/20 bg-amber-950/20 p-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-amber-200"><ShieldCheck className="h-4 w-4" /> Safe inspection</div>
                <p className="mt-2 text-xs leading-relaxed text-slate-400">Binary content is read as data only. No ROM, executable, script or firmware is launched, patched or reconstructed.</p>
              </div>
            </aside>
          </div>
        ) : (
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1.35fr)_minmax(280px,0.65fr)]">
            <div className="flex min-h-[520px] flex-col overflow-hidden rounded-xl border border-slate-800 bg-slate-900/60">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 p-3">
                <div className="flex items-center gap-2"><FileCode2 className="h-4 w-4 text-blue-300" /><span className="text-sm font-semibold">Source editor</span></div>
                <select aria-label="Source language" value={language} onChange={(event) => changeLanguage(event.target.value as 'wat' | 'c' | 'rust')} className="min-h-10 rounded-lg border border-slate-700 bg-slate-950 px-3 text-xs">
                  <option value="wat">WebAssembly Text (WAT)</option><option value="c">C</option><option value="rust">Rust</option>
                </select>
              </div>
              <textarea aria-label="WebAssembly source editor" spellCheck={false} value={source} onChange={(event) => setSource(event.target.value)} className="min-h-[360px] flex-1 resize-y bg-[#070b12] p-4 font-mono text-xs leading-6 text-slate-200 outline-none focus:ring-1 focus:ring-inset focus:ring-blue-500" />
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 p-3">
                <span className="text-[11px] text-slate-500">{source.length.toLocaleString('id-ID')} characters · local draft</span>
                <div className="flex flex-wrap gap-2">
                  <button type="button" disabled={language !== 'wat' || isCompilingWat} onClick={() => { void compileWat(); }} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-emerald-700 px-3 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40"><Cpu className="h-4 w-4" /> {isCompilingWat ? 'Compiling…' : 'Compile WAT'}</button>
                  <button type="button" onClick={() => { void copySource(); }} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-700 px-3 text-xs"><Copy className="h-4 w-4" /> Copy</button>
                  <button type="button" onClick={() => downloadText(language === 'wat' ? 'module.wat' : language === 'c' ? 'module.c' : 'module.rs', source, 'text/plain')} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-blue-600 px-3 text-xs font-semibold text-white"><Download className="h-4 w-4" /> Save source</button>
                </div>
              </div>
            </div>
            <aside className="flex flex-col gap-3">
              <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
                <div className="flex items-center justify-between gap-2"><h2 className="text-sm font-semibold">Module validation</h2>{wasmStatus === 'valid' ? <CheckCircle2 className="h-4 w-4 text-emerald-400" /> : <Cpu className="h-4 w-4 text-slate-400" />}</div>
                <p className="mt-1 text-xs text-slate-500">Validate a compiled module in a dedicated worker with a bounded timeout; inspect its sections, imports and exports.</p>
                <button type="button" onClick={() => fileInputRef.current?.click()} className="mt-3 inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-3 text-xs font-semibold text-white"><FileUp className="h-4 w-4" /> Load .wasm module</button>
                <input ref={fileInputRef} className="sr-only" type="file" accept=".wasm,application/wasm" onChange={(event) => { void handleFile(event.currentTarget.files?.[0]); event.currentTarget.value = ''; }} />
                {fileName && <div className="mt-2 truncate text-[11px] text-slate-400">{fileName}</div>}
                {wasmStatus === 'valid' && <div className="mt-2 text-xs text-emerald-300">Valid module · worker validation only</div>}
                {wasmStatus === 'invalid' && <div className="mt-2 text-xs text-rose-300">Module validation failed</div>}
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
                <h2 className="text-sm font-semibold">Exports</h2>
                <ul className="mt-2 space-y-1 text-xs text-slate-300">{wasmExports.length ? wasmExports.map((item) => <li key={item} className="rounded bg-slate-950 px-2 py-1 font-mono">{item}</li>) : <li className="text-slate-500">No module loaded</li>}</ul>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
                <h2 className="text-sm font-semibold">Imports</h2>
                <ul className="mt-2 space-y-1 text-xs text-slate-300">{wasmImports.length ? wasmImports.map((item) => <li key={item} className="rounded bg-slate-950 px-2 py-1 font-mono break-all">{item}</li>) : <li className="text-slate-500">No imports required or module not loaded</li>}</ul>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
                <h2 className="text-sm font-semibold">Sections ({wasmSections.length})</h2>
                <ul className="mt-2 max-h-52 space-y-1 overflow-y-auto text-xs text-slate-300">
                  {wasmSections.length ? wasmSections.map((section) => (
                    <li key={section.offset} className="flex items-center justify-between gap-2 rounded bg-slate-950 px-2 py-1.5">
                      <span className="min-w-0 truncate font-mono">{section.customName || section.name}</span>
                      <span className="shrink-0 text-[10px] text-slate-500">0x{section.offset.toString(16).toUpperCase()} · {formatBytes(section.size)}</span>
                    </li>
                  )) : <li className="text-slate-500">No sections inspected</li>}
                </ul>
              </div>
              <div className="rounded-xl border border-amber-500/20 bg-amber-950/20 p-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-amber-200"><AlertTriangle className="h-4 w-4" /> Build boundary</div>
                <p className="mt-2 text-xs leading-relaxed text-slate-400">WAT compilation uses the local WABT toolchain in a short-lived Web Worker with a source-size cap and timeout. The generated module is validated and saved locally, never instantiated or run. C/Rust remain editable source drafts until their native toolchains can be isolated separately.</p>
              </div>
            </aside>
          </div>
        )}

        {(error || notice) && <div role={error ? 'alert' : 'status'} className={'rounded-lg border p-3 text-xs ' + (error ? 'border-rose-500/30 bg-rose-950/30 text-rose-200' : 'border-emerald-500/30 bg-emerald-950/20 text-emerald-200')}>{error || notice}</div>}
        <p className="text-[11px] text-slate-600">Local-first tooling · bounded source and binary inputs · worker timeouts · no module execution · no automatic ROM modification · no remote upload.</p>
      </div>
    </section>
  );
}
