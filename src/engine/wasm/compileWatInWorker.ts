import { MAX_WASM_MODULE_BYTES } from './moduleInspector';
import { validateWatSource } from './compilerLimits';

export interface WatCompilationResult {
  bytes: Uint8Array;
  imports: string[];
  exports: string[];
  sections: import('./moduleInspector').WasmSectionSummary[];
  log: string;
}

interface WatWorkerMessage {
  ok: boolean;
  buffer?: ArrayBuffer;
  imports?: string[];
  exports?: string[];
  sections?: WatCompilationResult['sections'];
  log?: string;
  error?: string;
}

const DEFAULT_TIMEOUT_MS = 6000;
const MAX_TIMEOUT_MS = 8000;

export function compileWatInWorker(
  source: string,
  requestedTimeoutMs = DEFAULT_TIMEOUT_MS
): Promise<WatCompilationResult> {
  try {
    validateWatSource(source);
  } catch (error) {
    return Promise.reject(error instanceof Error ? error : new Error('WAT_SOURCE_INVALID'));
  }
  if (typeof Worker === 'undefined') {
    return Promise.reject(new Error('WAT_WORKER_UNAVAILABLE'));
  }

  const timeoutMs = Number.isFinite(requestedTimeoutMs)
    ? Math.max(1000, Math.min(MAX_TIMEOUT_MS, Math.floor(requestedTimeoutMs)))
    : DEFAULT_TIMEOUT_MS;

  return new Promise((resolve, reject) => {
    let worker: Worker;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    let settled = false;

    const finish = (error?: Error, result?: WatCompilationResult) => {
      if (settled) return;
      settled = true;
      if (timeout !== undefined) clearTimeout(timeout);
      worker.terminate();
      if (error) reject(error);
      else if (result) resolve(result);
      else reject(new Error('WAT_WORKER_EMPTY_RESULT'));
    };

    try {
      worker = new Worker(new URL('../../workers/watCompile.worker.ts', import.meta.url), {
        type: 'module',
        name: 'mungil-wat-compiler',
      });
    } catch {
      reject(new Error('WAT_WORKER_START_FAILED'));
      return;
    }

    timeout = setTimeout(() => finish(new Error('WAT_COMPILE_TIMEOUT')), timeoutMs);
    worker.onmessage = (event: MessageEvent<WatWorkerMessage>) => {
      const message = event.data;
      if (!message || message.ok !== true || !(message.buffer instanceof ArrayBuffer)) {
        finish(new Error((message?.error || 'WAT_COMPILE_FAILED').slice(0, 240)));
        return;
      }
      if (message.buffer.byteLength < 8 || message.buffer.byteLength > MAX_WASM_MODULE_BYTES) {
        finish(new Error('WASM_OUTPUT_SIZE_INVALID'));
        return;
      }
      finish(undefined, {
        bytes: new Uint8Array(message.buffer),
        imports: Array.isArray(message.imports) ? message.imports : [],
        exports: Array.isArray(message.exports) ? message.exports : [],
        sections: Array.isArray(message.sections) ? message.sections : [],
        log: typeof message.log === 'string' ? message.log.slice(0, 2000) : '',
      });
    };
    worker.onerror = (event: ErrorEvent) => {
      event.preventDefault();
      finish(new Error('WAT_WORKER_RUNTIME_ERROR'));
    };
    worker.onmessageerror = () => finish(new Error('WAT_WORKER_MESSAGE_ERROR'));
    try {
      worker.postMessage({ source });
    } catch {
      finish(new Error('WAT_WORKER_POST_MESSAGE_FAILED'));
    }
  });
}
