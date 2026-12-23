/** Shared Blob/FileReader compatibility for Three.js GLTFExporter in Node runtimes. */
export function ensureGlbBinaryFileReaderSupport(): void {
  if (typeof globalThis.FileReader !== "undefined") return;
  class BlobFileReaderPolyfill {
    result: string | ArrayBuffer | null = null;
    error: DOMException | null = null;
    readyState = 0;
    onloadend: ((event: ProgressEvent<FileReader>) => void) | null = null;
    onerror: ((event: ProgressEvent<FileReader>) => void) | null = null;

    readAsArrayBuffer(blob: Blob): void {
      this.readyState = 1;
      void blob
        .arrayBuffer()
        .then((buffer) => {
          this.result = buffer;
          this.readyState = 2;
          this.onloadend?.({} as ProgressEvent<FileReader>);
        })
        .catch((error: unknown) => {
          this.error =
            error instanceof DOMException
              ? error
              : new DOMException(String(error));
          this.readyState = 2;
          this.onerror?.({} as ProgressEvent<FileReader>);
          this.onloadend?.({} as ProgressEvent<FileReader>);
        });
    }
  }
  Object.defineProperty(globalThis, "FileReader", {
    value: BlobFileReaderPolyfill,
    configurable: true,
    writable: true,
  });
}
