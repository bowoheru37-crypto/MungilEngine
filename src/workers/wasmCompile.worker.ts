import { inspectWasmSections, MAX_WASM_MODULE_BYTES } from '../engine/wasm/moduleInspector';

interface CompileRequest {
  buffer: ArrayBuffer;
}

function safeErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message.slice(0, 180);
  return 'WASM_VALIDATION_FAILED';
}

self.addEventListener('message', (event: MessageEvent<CompileRequest>) => {
  try {
    if (!event.data || !(event.data.buffer instanceof ArrayBuffer)) {
      self.postMessage({ ok: false, error: 'WASM_WORKER_INPUT_INVALID' });
      return;
    }
    if (event.data.buffer.byteLength === 0 || event.data.buffer.byteLength > MAX_WASM_MODULE_BYTES) {
      self.postMessage({ ok: false, error: 'WASM_MODULE_SIZE_LIMIT' });
      return;
    }

    const bytes = new Uint8Array(event.data.buffer);
    const sections = inspectWasmSections(bytes);
    void WebAssembly.compile(bytes).then((module) => {
      self.postMessage({
        ok: true,
        result: {
          sections,
          imports: WebAssembly.Module.imports(module).map((item) => item.module + '.' + item.name + ' (' + item.kind + ')'),
          exports: WebAssembly.Module.exports(module).map((item) => item.name + ' (' + item.kind + ')'),
        },
      });
    }).catch((error: unknown) => {
      self.postMessage({ ok: false, error: safeErrorMessage(error) });
    });
  } catch (error) {
    self.postMessage({ ok: false, error: safeErrorMessage(error) });
  }
});
