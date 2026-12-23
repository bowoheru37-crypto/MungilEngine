/** Decode a base64 payload into bytes using the browser-compatible decoder. */
export function base64ToUint8(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/**
 * Shared safe DOM export/download helpers (browser-guarded).
 */
export function triggerBlobDownload(
  filename: string,
  data: BlobPart,
  mime: string,
  revokeDelayMs = 1500
): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return;
  const blob = new Blob([data], { type: mime });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  if (typeof window !== 'undefined') {
    window.setTimeout(() => URL.revokeObjectURL(url), revokeDelayMs);
  } else {
    setTimeout(() => URL.revokeObjectURL(url), revokeDelayMs);
  }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

