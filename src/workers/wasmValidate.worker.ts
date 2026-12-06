import {
  inspectWasmImportsExports,
  inspectWasmSections,
  MAX_WASM_MODULE_BYTES,
} from '../engine/wasm/moduleInspector';

interface ValidationRequest {
  buffer: ArrayBuffer;
}

function safeErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message.slice(0, 180);
  return 'WASM_VALIDATION_FAILED';
}

self.addEventListener('message', (event: MessageEvent<ValidationRequest>) => {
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
    if (!WebAssembly.validate(bytes)) {
      self.postMessage({ ok: false, error: 'WASM_BINARY_INVALID' });
      return;
    }

    const metadata = inspectWasmImportsExports(bytes);
    self.postMessage({
      ok: true,
      result: {
        sections,
        imports: metadata.imports,
        exports: metadata.exports,
      },
    });
  } catch (error) {
    self.postMessage({ ok: false, error: safeErrorMessage(error) });
  }
});
