import wabtFactory from 'wabt';
import { inspectWasmImportsExports, inspectWasmSections, MAX_WASM_MODULE_BYTES } from '../engine/wasm/moduleInspector';
import { validateWatSource } from '../engine/wasm/compilerLimits';

interface CompileRequest {
  source?: unknown;
}

interface WorkerScope {
  addEventListener(type: 'message', listener: (event: MessageEvent<CompileRequest>) => void): void;
  postMessage(message: unknown, transfer?: Transferable[]): void;
}

const workerScope = self as unknown as WorkerScope;
let wabtPromise: ReturnType<typeof wabtFactory> | null = null;

function safeErrorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : 'WAT_COMPILE_FAILED';
  return raw.replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, 240);
}

workerScope.addEventListener('message', (event) => {
  void (async () => {
    let parsed: ReturnType<Awaited<ReturnType<typeof wabtFactory>>['parseWat']> | undefined;
    try {
      const source = validateWatSource(event.data?.source);
      const wabt = await (wabtPromise ??= wabtFactory());
      parsed = wabt.parseWat('module.wat', source);
      parsed.resolveNames();
      parsed.validate();

      const output = parsed.toBinary({
        log: false,
        canonicalize_lebs: true,
        relocatable: false,
        write_debug_names: true,
      });
      if (output.buffer.byteLength < 8 || output.buffer.byteLength > MAX_WASM_MODULE_BYTES) {
        throw new Error('WASM_OUTPUT_SIZE_INVALID');
      }

      const bytes = output.buffer.slice();
      const validationBytes = new Uint8Array(bytes.byteLength);
      validationBytes.set(bytes);
      if (!WebAssembly.validate(validationBytes.buffer)) throw new Error('WASM_OUTPUT_INVALID');
      const sections = inspectWasmSections(bytes);
      const metadata = inspectWasmImportsExports(bytes);
      const transferBuffer = bytes.buffer as ArrayBuffer;
      workerScope.postMessage({
        ok: true,
        buffer: transferBuffer,
        imports: metadata.imports,
        exports: metadata.exports,
        sections,
        log: output.log,
      }, [transferBuffer]);
    } catch (error) {
      workerScope.postMessage({ ok: false, error: safeErrorMessage(error) });
    } finally {
      parsed?.destroy();
    }
  })();
});
