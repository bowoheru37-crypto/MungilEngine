import { MAX_WASM_MODULE_BYTES, type WasmSectionSummary } from './moduleInspector';

export interface WasmWorkerCompilationResult {
  imports: string[];
  exports: string[];
  sections: WasmSectionSummary[];
}

interface WasmWorkerMessage {
  ok: boolean;
  result?: WasmWorkerCompilationResult;
  error?: string;
}

const DEFAULT_TIMEOUT_MS = 5000;
const MAX_TIMEOUT_MS = 8000;

export function compileWasmInWorker(
  bytes: Uint8Array,
  requestedTimeoutMs = DEFAULT_TIMEOUT_MS
): Promise<WasmWorkerCompilationResult> {
  if (!(bytes instanceof Uint8Array) || bytes.byteLength === 0) {
    return Promise.reject(new Error('WASM_INPUT_INVALID'));
  }
  if (bytes.byteLength > MAX_WASM_MODULE_BYTES) {
    return Promise.reject(new Error('WASM_MODULE_SIZE_LIMIT'));
  }
  if (typeof Worker === 'undefined') {
    return Promise.reject(new Error('WASM_WORKER_UNAVAILABLE'));
  }

  const timeoutMs = Number.isFinite(requestedTimeoutMs)
    ? Math.max(1000, Math.min(MAX_TIMEOUT_MS, Math.floor(requestedTimeoutMs)))
    : DEFAULT_TIMEOUT_MS;

  return new Promise((resolve, reject) => {
    let settled = false;
    let worker: Worker;
    let timeout: ReturnType<typeof setTimeout>;

    const finish = (error?: Error, result?: WasmWorkerCompilationResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      worker.terminate();
      if (error) reject(error);
      else if (result) resolve(result);
      else reject(new Error('WASM_WORKER_EMPTY_RESULT'));
    };

    try {
      worker = new Worker(new URL('../../workers/wasmCompile.worker.ts', import.meta.url), {
        type: 'module',
        name: 'mungil-wasm-validator',
      });
    } catch {
      return reject(new Error('WASM_WORKER_START_FAILED'));
    }

    timeout = setTimeout(() => finish(new Error('WASM_VALIDATION_TIMEOUT')), timeoutMs);
    worker.onmessage = (event: MessageEvent<WasmWorkerMessage>) => {
      const message = event.data;
      if (!message || message.ok !== true || !message.result) {
        finish(new Error((message?.error || 'WASM_VALIDATION_FAILED').slice(0, 180)));
        return;
      }
      finish(undefined, message.result);
    };
    worker.onerror = (event: ErrorEvent) => {
      event.preventDefault();
      finish(new Error('WASM_WORKER_RUNTIME_ERROR'));
    };
    worker.onmessageerror = () => finish(new Error('WASM_WORKER_MESSAGE_ERROR'));

    const copy = bytes.slice();
    try {
      worker.postMessage({ buffer: copy.buffer }, [copy.buffer]);
    } catch {
      finish(new Error('WASM_WORKER_POST_MESSAGE_FAILED'));
    }
  });
}
