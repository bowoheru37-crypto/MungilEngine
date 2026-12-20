/**
 * Build-only boundary for WABT's Node filesystem branch.
 * Browser workers load the embedded WABT WebAssembly binary through fetch;
 * reaching this filesystem shim is always a configuration/runtime error.
 */
export function readFileSync(_filename: string): never {
  throw new Error('WABT_NODE_FILESYSTEM_UNAVAILABLE_IN_BROWSER');
}

const browserFs = Object.freeze({ readFileSync });
export default browserFs;
